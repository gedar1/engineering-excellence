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

export class GeminiLanguageModel implements LanguageModel {
  constructor(
    private readonly client: GeminiClient,
    private readonly modelName: string,
  ) {}

  static fromEnvironment(
    environment: NodeJS.ProcessEnv = process.env,
  ): GeminiLanguageModel {
    const apiKey = environment.GEMINI_API_KEY;
    if (!apiKey)
      throw new Error('GEMINI_API_KEY is required when MODEL_PROVIDER=gemini');
    return new GeminiLanguageModel(
      new GoogleGenAI({ apiKey }) as unknown as GeminiClient,
      environment.GEMINI_MODEL ?? 'gemini-2.0-flash',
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
      if (
        usage?.promptTokenCount !== undefined ||
        usage?.candidatesTokenCount !== undefined ||
        usage?.totalTokenCount !== undefined
      ) {
        result.usage = {
          inputTokens: usage.promptTokenCount ?? 0,
          outputTokens: usage.candidatesTokenCount ?? 0,
          totalTokens: usage.totalTokenCount ?? 0,
          source: 'provider',
        };
      }
      result.latencyMs = Math.round(performance.now() - started);
      return result;
    } catch (error) {
      throw new Error(
        `Gemini provider request failed: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
    }
  }
}
