import type { LanguageModel } from '../types/language-model.js';
import { CostModel, isValidTokenUsage } from './cost-model.js';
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
  /** Legacy precomputed cost support for callers that already own cost data. */
  cost?: EvaluationCost;
  costModel?: CostModel;
  minPassRate?: number;
  /** Maximum confirmed estimated cost in USD. Unavailable cost never fails this gate. */
  maxEstimatedCost?: number;
}

function evaluateCase(
  model: LanguageModel,
  evaluationCase: EvaluationCase,
  now: () => number,
): EvaluationCaseResult {
  const startedAt = now();

  try {
    const output = model.generate(evaluationCase.input) as Extract<
      Awaited<ReturnType<LanguageModel['generate']>>,
      { answer: string }
    >;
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
      usage: output.usage,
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
  const usages = results.map((result) => result.usage);
  const hasUsage =
    results.length > 0 && usages.every((usage) => isValidTokenUsage(usage));
  const inputTokens = hasUsage
    ? usages.reduce((total, usage) => total + (usage?.inputTokens ?? 0), 0)
    : 0;
  const outputTokens = hasUsage
    ? usages.reduce((total, usage) => total + (usage?.outputTokens ?? 0), 0)
    : 0;
  const totalTokens = hasUsage
    ? usages.reduce((total, usage) => total + (usage?.totalTokens ?? 0), 0)
    : 0;

  let cost: EvaluationCost = options.cost ?? { status: 'unavailable' };
  if (options.costModel && hasUsage) {
    const estimates = results.map((result) =>
      options.costModel?.estimate(result.output?.modelName ?? '', result.usage),
    );
    if (estimates.every((estimate) => estimate?.status === 'configured')) {
      const amount = estimates.reduce(
        (total, estimate) => total + (estimate?.amount ?? 0),
        0,
      );
      cost = {
        status: 'configured',
        amount,
        averageAmount: results.length === 0 ? 0 : amount / results.length,
        currency: 'USD',
        unit: 'USD_PER_1K_TOKENS',
      };
    } else {
      cost = { status: 'unavailable' };
    }
  }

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
    tokenStatus: hasUsage ? ('available' as const) : ('unavailable' as const),
    inputTokens,
    outputTokens,
    totalTokens,
    estimatedCost: cost.status === 'configured' ? cost.amount : undefined,
    averageEstimatedCost:
      cost.status === 'configured'
        ? (cost.averageAmount ?? cost.amount)
        : undefined,
  };

  const budgetGate =
    options.maxEstimatedCost === undefined || cost.status === 'unavailable'
      ? { status: 'unavailable' as const }
      : {
          limit: options.maxEstimatedCost,
          status:
            (cost.amount ?? 0) <= options.maxEstimatedCost
              ? ('passed' as const)
              : ('failed' as const),
          estimatedCost: cost.amount,
        };

  return {
    datasetVersion: dataset.version,
    results,
    metrics,
    qualityGate: {
      minPassRate,
      passed: errors === 0 && metrics.passRate >= minPassRate,
    },
    budgetGate,
    cost,
  };
}
