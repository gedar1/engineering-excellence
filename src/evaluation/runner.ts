import type { LanguageModel } from '../types/language-model.js';
import type {
  EvaluationCase,
  EvaluationCaseResult,
  EvaluationCost,
  EvaluationDataset,
  EvaluationReport,
} from './types.js';

export const DEFAULT_MIN_PASS_RATE = 1;

export interface EvaluationRunnerOptions {
  now?: () => number;
  cost?: EvaluationCost;
  minPassRate?: number;
}

function evaluateCase(
  model: LanguageModel,
  evaluationCase: EvaluationCase,
  now: () => number,
): EvaluationCaseResult {
  const startedAt = now();

  try {
    const output = model.generate(evaluationCase.input);
    const latencyMs = Math.max(0, now() - startedAt);
    const passed =
      evaluationCase.criterion.type === 'exact-match' &&
      output.answer === evaluationCase.criterion.expectedAnswer &&
      output.modelName === evaluationCase.criterion.expectedModelName;

    return {
      caseId: evaluationCase.id,
      status: passed ? 'passed' : 'failed',
      latencyMs,
      output,
    };
  } catch (error: unknown) {
    return {
      caseId: evaluationCase.id,
      status: 'error',
      latencyMs: Math.max(0, now() - startedAt),
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export function evaluateDataset(
  model: LanguageModel,
  dataset: EvaluationDataset,
  options: EvaluationRunnerOptions = {},
): EvaluationReport {
  const now = options.now ?? (() => performance.now());
  const startedAt = now();
  const results = dataset.cases
    .filter((evaluationCase) => evaluationCase.scope === 'in-scope')
    .map((evaluationCase) => evaluateCase(model, evaluationCase, now));
  const totalLatencyMs = Math.max(0, now() - startedAt);
  const passed = results.filter((result) => result.status === 'passed').length;
  const failed = results.filter((result) => result.status === 'failed').length;
  const errors = results.filter((result) => result.status === 'error').length;
  const minPassRate = options.minPassRate ?? DEFAULT_MIN_PASS_RATE;

  const metrics = {
    executed: results.length,
    passed,
    failed,
    errors,
    passRate: results.length === 0 ? 0 : passed / results.length,
    totalLatencyMs,
    averageLatencyMs:
      results.length === 0
        ? 0
        : results.reduce((total, result) => total + result.latencyMs, 0) /
          results.length,
  };

  return {
    datasetVersion: dataset.version,
    results,
    metrics,
    qualityGate: {
      minPassRate,
      passed: errors === 0 && metrics.passRate >= minPassRate,
    },
    cost: options.cost ?? { status: 'unavailable' },
  };
}
