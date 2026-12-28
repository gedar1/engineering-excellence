import { describe, expect, it } from 'vitest';
import {
  GeminiLanguageModel,
  type GeminiClient,
} from '../src/infrastructure/gemini-language-model.js';

describe('GeminiLanguageModel', () => {
  it('normalizes provider text and usage metadata', async () => {
    let request: { model: string; contents: string } | undefined;
    const client: GeminiClient = {
      models: {
        generateContent: async (options) => {
          request = options;
          return {
            text: 'answer',
            usageMetadata: {
              promptTokenCount: 3,
              candidatesTokenCount: 4,
              totalTokenCount: 7,
            },
          };
        },
      },
    };
    const result = await new GeminiLanguageModel(client, 'test-model').generate(
      { question: 'question' },
    );
    expect(request).toEqual({
      model: 'test-model',
      contents: 'question',
    });
    expect(result.answer).toBe('answer');
    expect(result.modelName).toBe('test-model');
    expect(result.usage).toEqual({
      inputTokens: 3,
      outputTokens: 4,
      totalTokens: 7,
      source: 'provider',
    });
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('leaves incomplete usage metadata unavailable', async () => {
    const client: GeminiClient = {
      models: {
        generateContent: async () => ({
          text: 'answer',
          usageMetadata: { promptTokenCount: 3, totalTokenCount: 7 },
        }),
      },
    };

    const result = await new GeminiLanguageModel(client, 'test-model').generate(
      { question: 'question' },
    );

    expect(result.usage).toBeUndefined();
  });

  it('leaves inconsistent usage metadata unavailable', async () => {
    const client: GeminiClient = {
      models: {
        generateContent: async () => ({
          text: 'answer',
          usageMetadata: {
            promptTokenCount: 3,
            candidatesTokenCount: 4,
            totalTokenCount: 99,
          },
        }),
      },
    };

    const result = await new GeminiLanguageModel(client, 'test-model').generate(
      { question: 'question' },
    );

    expect(result.usage).toBeUndefined();
  });

  it('rejects a missing or blank API key without exposing it', () => {
    expect(() =>
      GeminiLanguageModel.fromEnvironment({ MODEL_PROVIDER: 'gemini' }),
    ).toThrow('GEMINI_API_KEY is required when MODEL_PROVIDER=gemini');
    expect(() =>
      GeminiLanguageModel.fromEnvironment({
        MODEL_PROVIDER: 'gemini',
        GEMINI_API_KEY: '   ',
      }),
    ).toThrow('GEMINI_API_KEY is required when MODEL_PROVIDER=gemini');
  });

  it('does not expose provider error details', async () => {
    const client: GeminiClient = {
      models: {
        generateContent: async () => {
          throw new Error('secret prompt and API key');
        },
      },
    };
    await expect(
      new GeminiLanguageModel(client, 'test-model').generate({
        question: 'private',
      }),
    ).rejects.toThrow('Gemini provider request failed: Error');
  });
});
