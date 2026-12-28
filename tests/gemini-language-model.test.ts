import { describe, expect, it } from 'vitest';
import {
  GeminiLanguageModel,
  type GeminiClient,
} from '../src/infrastructure/gemini-language-model.js';

describe('GeminiLanguageModel', () => {
  it('normalizes provider text and usage metadata', async () => {
    const client: GeminiClient = {
      models: {
        generateContent: async () => ({
          text: 'answer',
          usageMetadata: {
            promptTokenCount: 3,
            candidatesTokenCount: 4,
            totalTokenCount: 7,
          },
        }),
      },
    };
    const result = await new GeminiLanguageModel(client, 'test-model').generate(
      { question: 'question' },
    );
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
