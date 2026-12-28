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
      description: 'Uses mocked provider output with alternate wording',
      scope: 'in-scope',
      input: { question: 'Explain Fastify.' },
      criterion: {
        type: 'contains-all',
        fragments: ['Node.js', 'web framework', 'HTTP'],
      },
    },
    {
      id: 'case-2',
      description: 'Reports a missing required concept',
      scope: 'in-scope',
      input: { question: 'Explain Fastify plugins.' },
      criterion: { type: 'contains', fragment: 'plugins' },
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

  it('evaluates open-ended criteria with a mock client and preserves usage', async () => {
    let calls = 0;
    const client: GeminiClient = {
      models: {
        generateContent: async ({ contents }) => {
          calls += 1;
          return {
            text: contents.includes('plugins')
              ? 'Fastify is a Node.js framework for HTTP services.'
              : 'Fastify is a Node.js web framework for HTTP servers with plugins.',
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

    expect(calls).toBe(2);
    expect(report.metrics).toMatchObject({
      passed: 1,
      failed: 1,
      errors: 0,
      tokenStatus: 'available',
      inputTokens: 4,
      outputTokens: 6,
      totalTokens: 10,
    });
    expect(report.results[1]?.criterionEvaluation?.missingFragments).toEqual([
      'plugins',
    ]);
    expect(report.cost).toEqual({ status: 'unavailable' });
  });
});
