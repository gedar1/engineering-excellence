import type {
  LanguageModelInput,
  LanguageModelOutput,
} from '../types/language-model.js';

export type EvaluationScope = 'in-scope' | 'out-of-scope';

export interface ExactMatchCriterion {
  type: 'exact-match';
  expectedAnswer: string;
  expectedModelName: string;
}

export interface ContainsCriterion {
  type: 'contains';
  fragment: string;
}

export interface ContainsAllCriterion {
  type: 'contains-all';
  fragments: string[];
}

export type EvaluationCriterion =
  ExactMatchCriterion | ContainsCriterion | ContainsAllCriterion;

export interface EvaluationCase {
  id: string;
  description: string;
  scope: EvaluationScope;
  input: LanguageModelInput;
  criterion: EvaluationCriterion;
  outOfScopeReason?: string;
}

export interface EvaluationDataset {
  version: string;
  description: string;
  cases: EvaluationCase[];
}

export type EvaluationCaseStatus = 'passed' | 'failed' | 'error';

export interface CriterionEvaluation {
  type: EvaluationCriterion['type'];
  passed: boolean;
  explanation: string;
  missingFragments?: string[];
}

export interface EvaluationCaseResult {
  caseId: string;
  status: EvaluationCaseStatus;
  latencyMs: number;
  criterionEvaluation?: CriterionEvaluation;
  output?: LanguageModelOutput;
  usage?: LanguageModelOutput['usage'];
  error?: string;
}

export type EvaluationCostStatus = 'unavailable' | 'configured';

export interface EvaluationCost {
  status: EvaluationCostStatus;
  amount?: number;
  averageAmount?: number;
  currency?: 'USD';
  unit?: 'USD_PER_1K_TOKENS';
}

export type EvaluationTokenStatus = 'available' | 'unavailable';

export interface EvaluationMetrics {
  executed: number;
  passed: number;
  failed: number;
  errors: number;
  passRate: number;
  totalLatencyMs: number;
  averageLatencyMs: number;
  tokenStatus: EvaluationTokenStatus;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCost: number | undefined;
  averageEstimatedCost: number | undefined;
}

export interface EvaluationQualityGate {
  minPassRate: number;
  passed: boolean;
}

export type EvaluationBudgetStatus = 'unavailable' | 'passed' | 'failed';

export interface EvaluationBudgetGate {
  status: EvaluationBudgetStatus;
  limit?: number;
  estimatedCost?: number;
}

export interface EvaluationReport {
  datasetVersion: string;
  results: EvaluationCaseResult[];
  metrics: EvaluationMetrics;
  qualityGate: EvaluationQualityGate;
  budgetGate: EvaluationBudgetGate;
  cost: EvaluationCost;
}
