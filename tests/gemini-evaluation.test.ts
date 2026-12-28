import { describe, expect, it } from 'vitest';
import type { GeminiClient } from '../src/infrastructure/gemini-language-model.js';
import { createGeminiEvaluationModel } from '../src/infrastructure/gemini-evaluation-factory.js';
import { evaluateDataset } from '../src/evaluation/runner.js';
import type { EvaluationDataset } from '../src/evaluation/types.js';

const environment = {
  MODEL_PROVIDER: 'gemini',
  GEMINI_API_KEY: 'test-key',
  GEMINI_MODEL: 'gemini-test-model',
};

const dataset: EvaluationDataset = {
  version: 'gemini-test',
  description: 'Mock Gemini evaluation',
  cases: [
    {
      id: 'case-1',
      description: 'Uses mocked provider output',
      scope: 'in-scope',
      input: { question: 'question' },
      criterion: {
        type: 'exact-match',
        expectedAnswer: 'answer',
        expectedModelName: 'gemini-test-model',
      },
    },
  ],
};

describe('Gemini evaluation factory', () => {
  it.each([
    ['MODEL_PROVIDER', { GEMINI_API_KEY: 'key', GEMINI_MODEL: 'gemini-model' }],
    [
      'GEMINI_API_KEY',
      { MODEL_PROVIDER: 'gemini', GEMINI_MODEL: 'gemini-model' },
    ],
    ['GEMINI_MODEL', { MODEL_PROVIDER: 'gemini', GEMINI_API_KEY: 'key' }],
  ])('rejects missing %s before using the client', (missing, values) => {
    let calls = 0;
    const client: GeminiClient = {
      models: {
        generateContent: async () => {
          calls += 1;
          return {};
        },
      },
    };
    expect(() => createGeminiEvaluationModel(values, client)).toThrow();
    expect(calls).toBe(0);
  });

  it('evaluates the dataset with a mock client and preserves provider usage', async () => {
    let calls = 0;
    const client: GeminiClient = {
      models: {
        generateContent: async () => {
          calls += 1;
          return {
            text: 'answer',
            usageMetadata: {
              promptTokenCount: 2,
              candidatesTokenCount: 3,
              totalTokenCount: 5,
            },
          };
        },
      },
    };
    const report = await evaluateDataset(
      createGeminiEvaluationModel(environment, client),
      dataset,
    );

    expect(calls).toBe(1);
    expect(report.metrics).toMatchObject({
      passed: 1,
      errors: 0,
      tokenStatus: 'available',
      inputTokens: 2,
      outputTokens: 3,
      totalTokens: 5,
    });
    expect(report.cost).toEqual({ status: 'unavailable' });
  });
});
