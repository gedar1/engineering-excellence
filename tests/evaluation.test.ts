import { describe, expect, it } from 'vitest';
import type { LanguageModel } from '../src/types/language-model.js';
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

describe('evaluation runner', () => {
  it('evaluates exact criteria and excludes out-of-scope cases', () => {
    const report = evaluateDataset(controlledModel, dataset, { now: () => 10 });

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

  it('captures model exceptions without aborting remaining cases', () => {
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

    const report = evaluateDataset(model, dataset, { now: () => 20 });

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

  it('reports non-negative per-case and aggregate latency and unavailable cost', () => {
    let tick = 0;
    const report = evaluateDataset(controlledModel, dataset, {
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

  it('passes the quality gate when the pass rate reaches the threshold', () => {
    const report = evaluateDataset(controlledModel, dataset, {
      now: () => 10,
      minPassRate: 0.5,
    });

    expect(report.qualityGate).toEqual({ minPassRate: 0.5, passed: true });
  });

  it('fails the quality gate when the pass rate is below the threshold', () => {
    const report = evaluateDataset(controlledModel, dataset, {
      now: () => 10,
      minPassRate: 1,
    });

    expect(report.qualityGate).toEqual({ minPassRate: 1, passed: false });
  });

  it('fails the quality gate when a case has an execution error', () => {
    const model: LanguageModel = {
      generate: () => {
        throw new Error('controlled failure');
      },
    };
    const report = evaluateDataset(model, dataset, {
      now: () => 10,
      minPassRate: 0,
    });

    expect(report.qualityGate).toEqual({ minPassRate: 0, passed: false });
  });

  it('supports explicitly configured cost without inventing a fake price', () => {
    const report = evaluateDataset(controlledModel, dataset, {
      now: () => 0,
      cost: { status: 'configured', amount: 0, currency: 'USD' },
    });

    expect(report.cost).toEqual({
      status: 'configured',
      amount: 0,
      currency: 'USD',
    });
  });
});
