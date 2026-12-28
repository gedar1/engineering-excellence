import { GoogleGenAI } from '@google/genai';
import { pathToFileURL } from 'node:url';

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const PROMPT = 'Reply with the single word OK.';
const SAFE_ERROR_NAMES = new Set([
  'Error',
  'TypeError',
  'AbortError',
  'TimeoutError',
  'NetworkError',
]);

export interface DiagnosticClient {
  models: {
    generateContent(options: { model: string; contents: string }): Promise<{
      text?: string;
      usageMetadata?: unknown;
    }>;
  };
}

export type DiagnosticResult =
  | {
      result: 'success';
      model: string;
      hasText: boolean;
      hasUsage: boolean;
    }
  | {
      result: 'error';
      model: string;
      name: string;
      status: number | null;
    };

function safeErrorName(error: unknown): string {
  if (error instanceof Error && SAFE_ERROR_NAMES.has(error.name))
    return error.name;
  return 'unknown error';
}

function httpStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' && Number.isInteger(status) ? status : null;
}

export async function diagnoseGemini(
  environment: NodeJS.ProcessEnv = process.env,
  client?: DiagnosticClient,
): Promise<DiagnosticResult> {
  const model = environment.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const apiKey = environment.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    return { result: 'error', model, name: 'MissingApiKey', status: null };
  }

  try {
    const diagnosticClient =
      client ?? (new GoogleGenAI({ apiKey }) as unknown as DiagnosticClient);
    const response = await diagnosticClient.models.generateContent({
      model,
      contents: PROMPT,
    });
    return {
      result: 'success',
      model,
      hasText: Boolean(response.text?.trim()),
      hasUsage: response.usageMetadata !== undefined,
    };
  } catch (error) {
    return {
      result: 'error',
      model,
      name: safeErrorName(error),
      status: httpStatus(error),
    };
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const result = await diagnoseGemini();
  process.stdout.write(`${JSON.stringify(result)}\n`);
  if (result.result === 'error') process.exitCode = 1;
}
