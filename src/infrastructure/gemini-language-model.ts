import { GoogleGenAI } from '@google/genai';
import type {
  LanguageModel,
  LanguageModelInput,
  LanguageModelOutput,
} from '../types/language-model.js';

export interface GeminiClient {
  models: {
    generateContent(options: {
      model: string;
      contents: string;
    }): Promise<GeminiResponse>;
  };
}
export interface GeminiResponse {
  text?: string;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

const DEFAULT_GEMINI_MODEL = 'gemini-2.0-flash';
const SAFE_ERROR_NAMES = new Set([
  'Error',
  'TypeError',
  'AbortError',
  'TimeoutError',
  'NetworkError',
]);

function hasCompleteUsage(
  usage: GeminiResponse['usageMetadata'],
): usage is Required<NonNullable<GeminiResponse['usageMetadata']>> {
  if (
    usage === undefined ||
    typeof usage.promptTokenCount !== 'number' ||
    !Number.isSafeInteger(usage.promptTokenCount) ||
    usage.promptTokenCount < 0 ||
    typeof usage.candidatesTokenCount !== 'number' ||
    !Number.isSafeInteger(usage.candidatesTokenCount) ||
    usage.candidatesTokenCount < 0 ||
    typeof usage.totalTokenCount !== 'number' ||
    !Number.isSafeInteger(usage.totalTokenCount) ||
    usage.totalTokenCount < 0
  ) {
    return false;
  }
  return (
    usage.totalTokenCount ===
    usage.promptTokenCount + usage.candidatesTokenCount
  );
}

function safeErrorName(error: unknown): string {
  if (!(error instanceof Error) || !SAFE_ERROR_NAMES.has(error.name))
    return 'unknown error';
  return error.name;
}

export class GeminiLanguageModel implements LanguageModel {
  constructor(
    private readonly client: GeminiClient,
    private readonly modelName: string,
  ) {}

  static fromEnvironment(
    environment: NodeJS.ProcessEnv = process.env,
    configuredModel?: string,
    client?: GeminiClient,
  ): GeminiLanguageModel {
    const apiKey = environment.GEMINI_API_KEY;
    if (!apiKey?.trim())
      throw new Error('GEMINI_API_KEY is required when MODEL_PROVIDER=gemini');
    return new GeminiLanguageModel(
      client ?? (new GoogleGenAI({ apiKey }) as unknown as GeminiClient),
      configuredModel?.trim() ||
        environment.GEMINI_MODEL?.trim() ||
        DEFAULT_GEMINI_MODEL,
    );
  }

  async generate(input: LanguageModelInput): Promise<LanguageModelOutput> {
    const started = performance.now();
    try {
      const response = await this.client.models.generateContent({
        model: this.modelName,
        contents: input.question,
      });
      const usage = response.usageMetadata;
      const result: LanguageModelOutput = {
        answer: response.text ?? '',
        modelName: this.modelName,
      };
      if (hasCompleteUsage(usage)) {
        result.usage = {
          inputTokens: usage.promptTokenCount,
          outputTokens: usage.candidatesTokenCount,
          totalTokens: usage.totalTokenCount,
          source: 'provider',
        };
      }
      result.latencyMs = Math.max(0, Math.round(performance.now() - started));
      return result;
    } catch (error) {
      throw new Error(
        `Gemini provider request failed: ${safeErrorName(error)}`,
      );
    }
  }
}
