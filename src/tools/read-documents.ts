import { lstat, open } from 'node:fs/promises';
import { TextDecoder } from 'node:util';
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

export const READ_DOCUMENT_LIMITS = {
  maxDocuments: 16,
  maxBytesPerDocument: 64 * 1024,
  maxTotalBytes: 256 * 1024,
} as const;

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

function isSameFile(
  first: { dev: number; ino: number },
  second: { dev: number; ino: number },
): boolean {
  return first.dev === second.dev && first.ino === second.ino;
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
    let totalBytes = 0;
    for (const requestedPath of paths) {
      const document = await this.readDocument(
        requestedPath,
        READ_DOCUMENT_LIMITS.maxTotalBytes - totalBytes,
      );
      if (!document) return failure('document request rejected');
      documents.push(document);
      totalBytes += Buffer.byteLength(document.content, 'utf8');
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
      argumentsValue.paths.length <= READ_DOCUMENT_LIMITS.maxDocuments &&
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
    remainingBytes: number,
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

    const maxBytes = Math.min(
      READ_DOCUMENT_LIMITS.maxBytesPerDocument,
      remainingBytes,
    );
    try {
      const rootStats = await lstat(this.root);
      if (!rootStats.isDirectory() || rootStats.isSymbolicLink())
        return undefined;
      if (await this.hasSymlink(this.root, candidate)) return undefined;
      const stats = await lstat(candidate);
      if (
        !stats.isFile() ||
        stats.isSymbolicLink() ||
        !Number.isSafeInteger(stats.size) ||
        stats.size > maxBytes
      )
        return undefined;

      const handle = await open(candidate, 'r');
      try {
        const openedStats = await handle.stat();
        if (
          !openedStats.isFile() ||
          !isSameFile(stats, openedStats) ||
          openedStats.size > maxBytes
        )
          return undefined;
        const content = await readUtf8(handle, maxBytes);
        if (content === undefined) return undefined;
        return {
          path: normalizedSource(this.root, candidate),
          content,
        };
      } finally {
        await handle.close();
      }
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

async function readUtf8(
  handle: Awaited<ReturnType<typeof open>>,
  maxBytes: number,
): Promise<string | undefined> {
  const buffer = Buffer.alloc(maxBytes + 1);
  let offset = 0;
  while (offset < buffer.length) {
    const { bytesRead } = await handle.read(
      buffer,
      offset,
      buffer.length - offset,
      offset,
    );
    if (bytesRead === 0) break;
    offset += bytesRead;
  }
  if (offset > maxBytes) return undefined;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(
      buffer.subarray(0, offset),
    );
  } catch {
    return undefined;
  }
}

export function createReadDocumentsTool(
  knowledgeRoot: string,
): ReadDocumentsTool {
  return new ReadDocumentsTool(knowledgeRoot);
}
