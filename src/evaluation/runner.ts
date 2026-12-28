import type { LanguageModel } from '../types/language-model.js';
import { CostModel, isValidTokenUsage } from './cost-model.js';
import type {
  EvaluationCase,
  EvaluationCaseResult,
  EvaluationCost,
  EvaluationCriterion,
  EvaluationDataset,
  EvaluationReport,
  CriterionEvaluation,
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

/** Normalizes open-ended text; this is lexical matching, not semantic truth evaluation. */
export function normalizeCriterionText(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function invalidDataset(): never {
  throw new Error(
    'Invalid evaluation dataset: cases contain an unsupported or malformed criterion',
  );
}

function validateCriterion(
  criterion: unknown,
): criterion is EvaluationCriterion {
  if (!criterion || typeof criterion !== 'object') invalidDataset();
  const value = criterion as Record<string, unknown>;
  if (value.type === 'exact-match') {
    if (
      typeof value.expectedAnswer !== 'string' ||
      value.expectedAnswer.trim() === ''
    )
      invalidDataset();
    if (
      typeof value.expectedModelName !== 'string' ||
      value.expectedModelName.trim() === ''
    )
      invalidDataset();
    return true;
  }
  if (value.type === 'contains') {
    if (
      typeof value.fragment !== 'string' ||
      normalizeCriterionText(value.fragment) === ''
    )
      invalidDataset();
    return true;
  }
  if (value.type === 'contains-all') {
    if (
      !Array.isArray(value.fragments) ||
      value.fragments.length === 0 ||
      value.fragments.some(
        (fragment) =>
          typeof fragment !== 'string' ||
          normalizeCriterionText(fragment) === '',
      )
    )
      invalidDataset();
    return true;
  }
  invalidDataset();
}

function validateDataset(dataset: EvaluationDataset): void {
  if (!dataset || typeof dataset !== 'object' || !Array.isArray(dataset.cases))
    invalidDataset();
  for (const evaluationCase of dataset.cases) {
    if (!evaluationCase || typeof evaluationCase !== 'object') invalidDataset();
    validateCriterion((evaluationCase as EvaluationCase).criterion);
  }
}

function evaluateCriterion(
  criterion: EvaluationCriterion,
  answer: string,
  modelName: string,
): CriterionEvaluation {
  if (criterion.type === 'exact-match') {
    const passed =
      answer === criterion.expectedAnswer &&
      modelName === criterion.expectedModelName;
    return {
      type: criterion.type,
      passed,
      explanation: passed
        ? 'Exact answer and model name matched.'
        : 'The answer or model name did not match exactly.',
    };
  }

  const normalizedAnswer = normalizeCriterionText(answer);
  const fragments =
    criterion.type === 'contains' ? [criterion.fragment] : criterion.fragments;
  const missingFragments = fragments.filter(
    (fragment) => !normalizedAnswer.includes(normalizeCriterionText(fragment)),
  );
  const passed = missingFragments.length === 0;
  return {
    type: criterion.type,
    passed,
    missingFragments: passed ? [] : missingFragments,
    explanation: passed
      ? `Required ${criterion.type === 'contains' ? 'fragment' : 'fragments'} were found after lexical normalization.`
      : `Missing required ${criterion.type === 'contains' ? 'fragment' : 'fragments'} after lexical normalization.`,
  };
}

async function evaluateCase(
  model: LanguageModel,
  evaluationCase: EvaluationCase,
  now: () => number,
): Promise<EvaluationCaseResult> {
  const startedAt = now();

  try {
    const output = await model.generate(evaluationCase.input);
    const latencyMs = Math.max(0, now() - startedAt);
    const criterionEvaluation = evaluateCriterion(
      evaluationCase.criterion,
      output.answer,
      output.modelName,
    );

    return {
      caseId: evaluationCase.id,
      status: criterionEvaluation.passed ? 'passed' : 'failed',
      latencyMs,
      criterionEvaluation,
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

export async function evaluateDataset(
  model: LanguageModel,
  dataset: EvaluationDataset,
  options: EvaluationRunnerOptions = {},
): Promise<EvaluationReport> {
  validateDataset(dataset);
  const now = options.now ?? (() => performance.now());
  const startedAt = now();
  const results: EvaluationCaseResult[] = [];
  for (const evaluationCase of dataset.cases) {
    if (evaluationCase.scope === 'in-scope') {
      results.push(await evaluateCase(model, evaluationCase, now));
    }
  }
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
