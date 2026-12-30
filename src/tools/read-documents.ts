import { lstat, readFile } from 'node:fs/promises';
import {
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
  win32,
} from 'node:path';
import type { Tool, ToolCall, ToolResult } from '../types/agent.js';

const ALLOWED_EXTENSIONS = new Set(['.md', '.txt']);

export interface ReadDocumentsArguments extends Record<string, unknown> {
  path?: string;
  paths?: string[];
}

interface DocumentData {
  path: string;
  content: string;
}

interface ReadDocumentsOutput {
  documents: DocumentData[];
}

function failure(error: string): ToolResult {
  return { success: false, error };
}

function isOutsideRoot(root: string, candidate: string): boolean {
  const pathFromRoot = relative(root, candidate);
  return (
    pathFromRoot === '..' ||
    pathFromRoot.startsWith(`..${sep}`) ||
    isAbsolute(pathFromRoot)
  );
}

function normalizedSource(root: string, candidate: string): string {
  return relative(root, candidate).replaceAll('\\', '/');
}

export class ReadDocumentsTool implements Tool<ReadDocumentsArguments> {
  readonly name = 'read_documents';
  private readonly root: string;

  constructor(knowledgeRoot: string) {
    this.root = resolve(knowledgeRoot);
  }

  async execute(
    call: ToolCall & { arguments: ReadDocumentsArguments },
  ): Promise<ToolResult> {
    const argumentsValue = call.arguments;
    const paths = this.getPaths(argumentsValue);
    if (!paths) return failure('invalid document path');

    const documents: DocumentData[] = [];
    for (const requestedPath of paths) {
      const document = await this.readDocument(requestedPath);
      if (!document) return failure('document request rejected');
      documents.push(document);
    }

    return {
      success: true,
      output: { documents } satisfies ReadDocumentsOutput,
    };
  }

  private getPaths(
    argumentsValue: ReadDocumentsArguments,
  ): string[] | undefined {
    if (
      typeof argumentsValue.path === 'string' &&
      argumentsValue.paths === undefined
    ) {
      return [argumentsValue.path];
    }
    if (
      Array.isArray(argumentsValue.paths) &&
      argumentsValue.paths.length > 0 &&
      argumentsValue.paths.every(
        (value): value is string => typeof value === 'string',
      )
    ) {
      return argumentsValue.paths;
    }
    return undefined;
  }

  private async readDocument(
    requestedPath: string,
  ): Promise<DocumentData | undefined> {
    if (
      requestedPath.split(/[\\/]/u).some((segment) => segment === '..') ||
      requestedPath.length === 0 ||
      isAbsolute(requestedPath) ||
      win32.isAbsolute(requestedPath)
    ) {
      return undefined;
    }

    const candidate = resolve(this.root, requestedPath);
    if (isOutsideRoot(this.root, candidate)) return undefined;
    if (!ALLOWED_EXTENSIONS.has(extname(candidate).toLowerCase()))
      return undefined;

    try {
      const rootStats = await lstat(this.root);
      if (!rootStats.isDirectory() || rootStats.isSymbolicLink())
        return undefined;
      if (await this.hasSymlink(this.root, candidate)) return undefined;
      const stats = await lstat(candidate);
      if (!stats.isFile() || stats.isSymbolicLink()) return undefined;
      return {
        path: normalizedSource(this.root, candidate),
        content: await readFile(candidate, 'utf8'),
      };
    } catch {
      return undefined;
    }
  }

  private async hasSymlink(root: string, candidate: string): Promise<boolean> {
    const pathFromRoot = relative(root, candidate);
    let current = root;
    for (const segment of pathFromRoot.split(/[\\/]/u)) {
      if (segment.length === 0) continue;
      current = join(current, segment);
      const stats = await lstat(current);
      if (stats.isSymbolicLink()) return true;
    }
    return false;
  }
}

export function createReadDocumentsTool(
  knowledgeRoot: string,
): ReadDocumentsTool {
  return new ReadDocumentsTool(knowledgeRoot);
}
