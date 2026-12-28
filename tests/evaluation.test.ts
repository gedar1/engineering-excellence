import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LanguageModel } from '../src/types/language-model.js';
import { CostModel } from '../src/evaluation/cost-model.js';
import { evaluateDataset } from '../src/evaluation/runner.js';
import type { EvaluationDataset } from '../src/evaluation/types.js';

const expectedAnswer = 'This is a simulated answer for the first iteration.';

const dataset: EvaluationDataset = {
  version: 'test-1',
  description: 'Controlled runner dataset',
  cases: [
    {
      id: 'passes',
      description: 'Matches the exact output',
      scope: 'in-scope',
      input: { question: 'A question' },
      criterion: {
        type: 'exact-match',
        expectedAnswer,
        expectedModelName: 'controlled-model',
      },
    },
    {
      id: 'fails',
      description: 'Does not match the exact answer',
      scope: 'in-scope',
      input: { question: 'Another question' },
      criterion: {
        type: 'exact-match',
        expectedAnswer: 'Different answer',
        expectedModelName: 'controlled-model',
      },
    },
    {
      id: 'excluded',
      description: 'Is deliberately excluded',
      scope: 'out-of-scope',
      input: { question: 'Out of scope' },
      criterion: {
        type: 'exact-match',
        expectedAnswer,
        expectedModelName: 'controlled-model',
      },
      outOfScopeReason: 'Not part of this evaluation',
    },
  ],
};

const controlledModel: LanguageModel = {
  generate: () => ({ answer: expectedAnswer, modelName: 'controlled-model' }),
};
const cliPath = resolve(process.cwd(), 'src/evaluation/cli.ts');
const tsxCliPath = resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
function runCli(
  minPassRate?: string,
  cwd = process.cwd(),
  extraEnvironment: Record<string, string> = {},
): { status: number; stdout: string } {
  try {
    return {
      status: 0,
      stdout: execFileSync(process.execPath, [tsxCliPath, cliPath], {
        cwd,
        env: {
          ...process.env,
          EVAL_MIN_PASS_RATE: minPassRate,
          ...extraEnvironment,
        },
        encoding: 'utf8',
      }),
    };
  } catch (error) {
    const result = error as { status?: number; stdout?: string };
    return { status: result.status ?? -1, stdout: result.stdout ?? '' };
  }
}

describe('evaluation runner', () => {
  it('evaluates exact criteria and excludes out-of-scope cases', async () => {
    const report = await evaluateDataset(controlledModel, dataset, {
      now: () => 10,
    });

    expect(report.results).toEqual([
      expect.objectContaining({ caseId: 'passes', status: 'passed' }),
      expect.objectContaining({ caseId: 'fails', status: 'failed' }),
    ]);
    expect(report.metrics).toMatchObject({
      executed: 2,
      passed: 1,
      failed: 1,
      errors: 0,
      passRate: 0.5,
    });
  });

  it('awaits asynchronous model responses', async () => {
    const model: LanguageModel = {
      generate: async () => ({
        answer: expectedAnswer,
        modelName: 'controlled-model',
      }),
    };

    const report = await evaluateDataset(model, {
      ...dataset,
      cases: [dataset.cases[0]!],
    });

    expect(report.results[0]).toMatchObject({
      caseId: 'passes',
      status: 'passed',
    });
  });
  it('captures model exceptions without aborting remaining cases', async () => {
    let calls = 0;
    const model: LanguageModel = {
      generate: (input) => {
        calls += 1;
        if (input.question === 'A question') {
          throw new Error('controlled failure');
        }
        return { answer: expectedAnswer, modelName: 'controlled-model' };
      },
    };

    const report = await evaluateDataset(model, dataset, { now: () => 20 });

    expect(calls).toBe(2);
    expect(report.results[0]).toMatchObject({
      caseId: 'passes',
      status: 'error',
      error: 'controlled failure',
    });
    expect(report.results[1]).toMatchObject({
      caseId: 'fails',
      status: 'failed',
    });
    expect(report.metrics).toMatchObject({
      executed: 2,
      passed: 0,
      failed: 1,
      errors: 1,
      passRate: 0,
    });
  });

  it('reports non-negative per-case and aggregate latency and unavailable cost', async () => {
    let tick = 0;
    const report = await evaluateDataset(controlledModel, dataset, {
      now: () => {
        tick += 3;
        return tick;
      },
    });

    expect(report.results.every((result) => result.latencyMs >= 0)).toBe(true);
    expect(report.metrics.totalLatencyMs).toBeGreaterThanOrEqual(0);
    expect(report.metrics.averageLatencyMs).toBeGreaterThanOrEqual(0);
    expect(report.cost).toEqual({ status: 'unavailable' });
  });

  it('passes the quality gate when the pass rate reaches the threshold', async () => {
    const report = await evaluateDataset(controlledModel, dataset, {
      now: () => 10,
      minPassRate: 0.5,
    });

    expect(report.qualityGate).toEqual({ minPassRate: 0.5, passed: true });
  });

  it('fails the quality gate when the pass rate is below the threshold', async () => {
    const report = await evaluateDataset(controlledModel, dataset, {
      now: () => 10,
      minPassRate: 1,
    });

    expect(report.qualityGate).toEqual({ minPassRate: 1, passed: false });
  });

  it('fails the quality gate when a case has an execution error', async () => {
    const model: LanguageModel = {
      generate: async () => {
        throw new Error('controlled failure');
      },
    };
    const report = await evaluateDataset(model, dataset, {
      now: () => 10,
      minPassRate: 0,
    });

    expect(report.qualityGate).toEqual({ minPassRate: 0, passed: false });
  });

  it('supports explicitly configured cost without inventing a fake price', async () => {
    const report = await evaluateDataset(controlledModel, dataset, {
      now: () => 0,
      cost: { status: 'configured', amount: 0, currency: 'USD' },
    });

    expect(report.cost).toEqual({
      status: 'configured',
      amount: 0,
      currency: 'USD',
    });
  });
  it('calculates configured synthetic cost and aggregates usage', async () => {
    const model: LanguageModel = {
      generate: (input) => ({
        answer: expectedAnswer,
        modelName: 'synthetic-model',
        usage: {
          inputTokens: input.question.length,
          outputTokens: 100,
          totalTokens: input.question.length + 100,
          source: 'estimated',
        },
      }),
    };
    const report = await evaluateDataset(model, dataset, {
      now: () => 0,
      costModel: new CostModel({
        'synthetic-model': {
          inputPricePer1KTokens: 2,
          outputPricePer1KTokens: 4,
        },
      }),
    });

    expect(report.metrics).toMatchObject({
      tokenStatus: 'available',
      inputTokens: 'A question'.length + 'Another question'.length,
      outputTokens: 200,
      totalTokens: 'A question'.length + 'Another question'.length + 200,
    });
    expect(report.cost).toEqual({
      status: 'configured',
      amount:
        (('A question'.length + 'Another question'.length) / 1000) * 2 +
        (200 / 1000) * 4,
      averageAmount:
        ((('A question'.length + 'Another question'.length) / 1000) * 2 +
          (200 / 1000) * 4) /
        2,
      currency: 'USD',
      unit: 'USD_PER_1K_TOKENS',
    });
  });

  it('marks malformed or inconsistent usage unavailable', async () => {
    const model: LanguageModel = {
      generate: (input) => ({
        answer: expectedAnswer,
        modelName: 'synthetic-model',
        usage: {
          inputTokens: input.question.length,
          outputTokens: Number.NaN,
          totalTokens: input.question.length,
          source: 'provider',
        },
      }),
    };
    const report = await evaluateDataset(model, dataset, {
      costModel: new CostModel({
        'synthetic-model': {
          inputPricePer1KTokens: 1,
          outputPricePer1KTokens: 1,
        },
      }),
    });

    expect(report.metrics.tokenStatus).toBe('unavailable');
    expect(report.metrics.totalTokens).toBe(0);
    expect(report.cost).toEqual({ status: 'unavailable' });

    const inconsistent = await evaluateDataset(
      {
        generate: () => ({
          answer: expectedAnswer,
          modelName: 'synthetic-model',
          usage: {
            inputTokens: 1,
            outputTokens: 2,
            totalTokens: 99,
            source: 'provider' as const,
          },
        }),
      },
      dataset,
    );
    expect(inconsistent.metrics.tokenStatus).toBe('unavailable');

    const invalidSource = await evaluateDataset(
      {
        generate: () => ({
          answer: expectedAnswer,
          modelName: 'synthetic-model',
          usage: {
            inputTokens: 1,
            outputTokens: 2,
            totalTokens: 3,
            source: 'unknown' as never,
          },
        }),
      },
      dataset,
    );
    expect(invalidSource.metrics.tokenStatus).toBe('unavailable');
  });

  it('keeps usage and cost unavailable for compatible outputs without usage', async () => {
    const report = await evaluateDataset(controlledModel, dataset, {
      now: () => 0,
      costModel: new CostModel({
        'controlled-model': {
          inputPricePer1KTokens: 1,
          outputPricePer1KTokens: 1,
        },
      }),
      maxEstimatedCost: 0,
    });

    expect(report.metrics.tokenStatus).toBe('unavailable');
    expect(report.cost).toEqual({ status: 'unavailable' });
    expect(report.budgetGate).toEqual({ status: 'unavailable' });
  });

  it('keeps quality independent from a passed or exceeded budget', async () => {
    const model: LanguageModel = {
      generate: (input) => ({
        answer: expectedAnswer,
        modelName: 'controlled-model',
        usage: {
          inputTokens: input.question.length,
          outputTokens: 100,
          totalTokens: input.question.length + 100,
          source: 'estimated',
        },
      }),
    };
    const costModel = new CostModel({
      'controlled-model': {
        inputPricePer1KTokens: 2,
        outputPricePer1KTokens: 4,
      },
    });
    const passed = await evaluateDataset(model, dataset, {
      costModel,
      maxEstimatedCost: 2,
      minPassRate: 0.5,
      now: () => 0,
    });
    const exceeded = await evaluateDataset(model, dataset, {
      costModel,
      maxEstimatedCost: 0,
      minPassRate: 0.5,
      now: () => 0,
    });

    expect(passed.qualityGate.passed).toBe(true);
    expect(passed.budgetGate.status).toBe('passed');
    expect(exceeded.qualityGate.passed).toBe(true);
    expect(exceeded.budgetGate.status).toBe('failed');
  });
});

describe('open-ended criteria', () => {
  const openEndedModel: LanguageModel = {
    generate: () => ({
      answer: 'Fastify\u00a0is a FAST, schema-based framework for Node.js!',
      modelName: 'open-model',
    }),
  };

  it('evaluates contains and contains-all with normalized text', async () => {
    const report = await evaluateDataset(openEndedModel, {
      version: 'open-1',
      description: 'Open-ended criteria',
      cases: [
        {
          id: 'contains',
          description: 'contains a concept',
          scope: 'in-scope',
          input: { question: 'What is Fastify?' },
          criterion: { type: 'contains', fragment: 'FAST schema based' },
        },
        {
          id: 'contains-all',
          description: 'contains all concepts',
          scope: 'in-scope',
          input: { question: 'What is Fastify?' },
          criterion: {
            type: 'contains-all',
            fragments: ['schema based', 'Node.js'],
          },
        },
      ],
    });

    expect(report.results).toEqual([
      expect.objectContaining({ caseId: 'contains', status: 'passed' }),
      expect.objectContaining({ caseId: 'contains-all', status: 'passed' }),
    ]);
    expect(report.results[0]?.criterionEvaluation).toMatchObject({
      type: 'contains',
      passed: true,
    });
  });

  it('explains missing concepts without claiming semantic truth', async () => {
    const report = await evaluateDataset(openEndedModel, {
      version: 'open-2',
      description: 'Open-ended criteria',
      cases: [
        {
          id: 'missing',
          description: 'missing concept',
          scope: 'in-scope',
          input: { question: 'What is Fastify?' },
          criterion: { type: 'contains-all', fragments: ['database'] },
        },
      ],
    });

    expect(report.results[0]).toMatchObject({
      status: 'failed',
      criterionEvaluation: {
        type: 'contains-all',
        missingFragments: ['database'],
      },
    });
    expect(report.results[0]?.criterionEvaluation?.explanation).toContain(
      'Missing required fragments',
    );
  });

  it('rejects invalid criteria with a sanitized error', async () => {
    await expect(
      evaluateDataset(openEndedModel, {
        version: 'invalid',
        description: 'invalid',
        cases: [
          {
            id: 'invalid',
            description: 'invalid',
            scope: 'in-scope',
            input: { question: 'secret prompt' },
            criterion: { type: 'unknown' } as never,
          },
        ],
      }),
    ).rejects.toThrow(
      'Invalid evaluation dataset: cases contain an unsupported or malformed criterion',
    );
  });
});

describe('evaluation CLI', () => {
  it('exits successfully and writes a passing quality gate report', () => {
    const result = runCli('1');
    expect(result.status).toBe(0);
    const report = JSON.parse(
      readFileSync(resolve(process.cwd(), 'eval/reports/report.json'), 'utf8'),
    ) as {
      metrics: {
        tokenStatus: string;
        inputTokens: number;
        outputTokens: number;
        totalTokens: number;
        estimatedCost?: number;
        averageEstimatedCost?: number;
      };
      cost: { status: string };
      budgetGate: { status: string };
      qualityGate: { minPassRate: number; passed: boolean };
    };
    const markdown = readFileSync(
      resolve(process.cwd(), 'eval/reports/report.md'),
      'utf8',
    );
    expect(report.qualityGate).toEqual({ minPassRate: 1, passed: true });
    expect(report.metrics).toMatchObject({
      tokenStatus: 'available',
      inputTokens: expect.any(Number),
      outputTokens: expect.any(Number),
      totalTokens: expect.any(Number),
    });
    expect(report.cost).toEqual({ status: 'unavailable' });
    expect(report.budgetGate).toEqual({ status: 'unavailable' });
    expect(markdown).toContain('- Input tokens:');
    expect(markdown).toContain('- Output tokens:');
    expect(markdown).toContain('- Total tokens:');
    expect(markdown).toContain('- Token data: available');
    expect(markdown).toContain('- Estimated cost: unavailable');
    expect(markdown).toContain('- Cost data: unavailable');
    expect(markdown).toContain('- Budget gate: unavailable');
  });

  it('serializes configured cost and budget metrics in JSON and Markdown', () => {
    const result = runCli('1', process.cwd(), {
      EVAL_INPUT_PRICE_USD_PER_1K_TOKENS: '1',
      EVAL_OUTPUT_PRICE_USD_PER_1K_TOKENS: '2',
      EVAL_MAX_ESTIMATED_COST: '10',
    });
    expect(result.status).toBe(0);
    const report = JSON.parse(
      readFileSync(resolve(process.cwd(), 'eval/reports/report.json'), 'utf8'),
    ) as {
      metrics: {
        estimatedCost: number;
        averageEstimatedCost: number;
      };
      cost: { status: string; amount: number; averageAmount: number };
      budgetGate: { status: string; limit: number; estimatedCost: number };
    };
    const markdown = readFileSync(
      resolve(process.cwd(), 'eval/reports/report.md'),
      'utf8',
    );
    expect(report.cost.status).toBe('configured');
    expect(report.cost.amount).toBeGreaterThan(0);
    expect(report.cost.averageAmount).toBeGreaterThan(0);
    expect(report.metrics.estimatedCost).toBe(report.cost.amount);
    expect(report.metrics.averageEstimatedCost).toBe(report.cost.averageAmount);
    expect(report.budgetGate).toMatchObject({ status: 'passed', limit: 10 });
    expect(report.budgetGate.estimatedCost).toBe(report.cost.amount);
    expect(markdown).toContain('- Cost data: configured');
    expect(markdown).toContain('- Budget gate: passed (limit 10 USD)');
  });

  it('exits unsuccessfully and writes a failing quality gate report', () => {
    const temporaryDirectory = mkdtempSync(join(tmpdir(), 'evaluation-cli-'));
    mkdirSync(join(temporaryDirectory, 'eval'));
    const dataset = JSON.parse(
      readFileSync(resolve(process.cwd(), 'eval/dataset.json'), 'utf8'),
    ) as EvaluationDataset;
    const [firstCase] = dataset.cases;
    if (!firstCase) {
      throw new Error('Expected evaluation dataset case');
    }
    if (firstCase.criterion.type !== 'exact-match') {
      throw new Error('Expected exact-match criterion');
    }
    firstCase.criterion.expectedAnswer = 'Different answer';
    writeFileSync(
      join(temporaryDirectory, 'eval/dataset.json'),
      JSON.stringify(dataset),
    );
    const result = runCli('0.9', temporaryDirectory);
    expect(result.status).toBe(1);
    const report = JSON.parse(
      readFileSync(
        join(temporaryDirectory, 'eval/reports/report.json'),
        'utf8',
      ),
    ) as { qualityGate: { minPassRate: number; passed: boolean } };
    expect(report.qualityGate).toEqual({ minPassRate: 0.9, passed: false });
  });

  it('rejects a blank or out-of-range threshold', () => {
    expect(runCli('').status).toBe(1);
    expect(runCli('1.1').status).toBe(1);
  });

  it('rejects invalid budget configuration and fails an exceeded budget independently', () => {
    expect(
      runCli('1', process.cwd(), { EVAL_MAX_ESTIMATED_COST: '' }).status,
    ).toBe(1);
    expect(
      runCli('1', process.cwd(), { EVAL_MAX_ESTIMATED_COST: '-1' }).status,
    ).toBe(1);

    const result = runCli('1', process.cwd(), {
      EVAL_MAX_ESTIMATED_COST: '0',
      EVAL_INPUT_PRICE_USD_PER_1K_TOKENS: '1',
      EVAL_OUTPUT_PRICE_USD_PER_1K_TOKENS: '1',
    });
    expect(result.status).toBe(1);
    const report = JSON.parse(
      readFileSync(resolve(process.cwd(), 'eval/reports/report.json'), 'utf8'),
    ) as {
      qualityGate: { passed: boolean };
      budgetGate: { status: string };
    };
    expect(report.qualityGate.passed).toBe(true);
    expect(report.budgetGate.status).toBe('failed');
  });
});
