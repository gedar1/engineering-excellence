import { describe, expect, it } from 'vitest';
import { FakeLanguageModel } from '../src/infrastructure/fake-language-model.js';
import type {
  LanguageModel,
  LanguageModelInput,
  LanguageModelOutput,
} from '../src/types/language-model.js';

describe('LanguageModel', () => {
  it('defines the typed input and output contract', () => {
    const model: LanguageModel = {
      generate: (input: LanguageModelInput): LanguageModelOutput => ({
        answer: input.question,
        modelName: 'contract-test',
      }),
    };

    expect(model.generate({ question: 'question' })).toEqual({
      answer: 'question',
      modelName: 'contract-test',
    });
  });

  it('returns a deterministic local fake response and model name', () => {
    const model = new FakeLanguageModel();

    expect(model.generate({ question: 'What is Fastify?' })).toEqual({
      answer: 'This is a simulated answer for the first iteration.',
      modelName: 'fake-language-model',
      usage: {
        inputTokens: 4,
        outputTokens: 13,
        totalTokens: 17,
        source: 'estimated',
      },
    });
    expect(model.generate({ question: 'Another question' })).toEqual({
      answer: 'This is a simulated answer for the first iteration.',
      modelName: 'fake-language-model',
      usage: {
        inputTokens: 4,
        outputTokens: 13,
        totalTokens: 17,
        source: 'estimated',
      },
    });
  });
});
