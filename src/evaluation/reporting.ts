import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { LanguageModel } from '../types/language-model.js';
import { CostModel } from './cost-model.js';
import { DEFAULT_MIN_PASS_RATE, evaluateDataset } from './runner.js';
import type { EvaluationDataset, EvaluationReport } from './types.js';

export const projectRoot = process.cwd();
export const datasetPath = resolve(projectRoot, 'eval/dataset.json');
export const geminiDatasetPath = resolve(
  projectRoot,
  'eval/gemini-dataset.json',
);

function readMinPassRate(): number {
  const configured = process.env.EVAL_MIN_PASS_RATE;
  if (configured === undefined) return DEFAULT_MIN_PASS_RATE;
  if (configured.trim() === '') {
    throw new Error('EVAL_MIN_PASS_RATE must be a number between 0 and 1');
  }
  const minPassRate = Number(configured);
  if (!Number.isFinite(minPassRate) || minPassRate < 0 || minPassRate > 1) {
    throw new Error('EVAL_MIN_PASS_RATE must be a number between 0 and 1');
  }
  return minPassRate;
}

function readNonNegativeNumber(name: string): number | undefined {
  const configured = process.env[name];
  if (configured === undefined) return undefined;
  if (configured.trim() === '') {
    throw new Error(`${name} must be a finite non-negative number`);
  }
  const value = Number(configured);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a finite non-negative number`);
  }
  return value;
}

function readCostConfiguration(modelName: string): CostModel | undefined {
  const inputPrice = readNonNegativeNumber(
    'EVAL_INPUT_PRICE_USD_PER_1K_TOKENS',
  );
  const outputPrice = readNonNegativeNumber(
    'EVAL_OUTPUT_PRICE_USD_PER_1K_TOKENS',
  );
  if (inputPrice === undefined && outputPrice === undefined) return undefined;
  if (inputPrice === undefined || outputPrice === undefined) {
    throw new Error(
      'EVAL_INPUT_PRICE_USD_PER_1K_TOKENS and EVAL_OUTPUT_PRICE_USD_PER_1K_TOKENS must be configured together',
    );
  }
  return new CostModel({
    [modelName]: {
      inputPricePer1KTokens: inputPrice,
      outputPricePer1KTokens: outputPrice,
    },
  });
}

export async function evaluateFromDataset(
  model: LanguageModel,
  selectedDatasetPath: string = datasetPath,
): Promise<EvaluationReport> {
  const dataset = JSON.parse(
    await readFile(selectedDatasetPath, 'utf8'),
  ) as EvaluationDataset;
  return evaluateDataset(model, dataset, {
    minPassRate: readMinPassRate(),
    maxEstimatedCost: readNonNegativeNumber('EVAL_MAX_ESTIMATED_COST'),
    costModel: readCostConfiguration(modelNameOf(model)),
  });
}

function modelNameOf(model: LanguageModel): string {
  return model.constructor.name === 'GeminiLanguageModel'
    ? (process.env.GEMINI_MODEL?.trim() ?? '')
    : 'fake-language-model';
}

function formatReportMarkdown(
  report: EvaluationReport,
  identification?: string,
): string {
  const { metrics } = report;
  const lines = [
    `# ${identification ? `${identification} ` : ''}Evaluation report`,
    '',
    `Dataset version: ${report.datasetVersion}`,
    ...(identification ? [`Provider: ${identification}`] : []),
    '',
    '## Summary',
    '',
    `- Executed: ${metrics.executed}`,
    `- Passed: ${metrics.passed}`,
    `- Failed: ${metrics.failed}`,
    `- Errors: ${metrics.errors}`,
    `- Pass rate: ${(metrics.passRate * 100).toFixed(2)}%`,
    `- Minimum pass rate: ${(report.qualityGate.minPassRate * 100).toFixed(2)}%`,
    `- Quality gate: ${report.qualityGate.passed ? 'passed' : 'failed'}`,
    `- Input tokens: ${metrics.tokenStatus === 'available' ? metrics.inputTokens : 'unavailable'}`,
    `- Output tokens: ${metrics.tokenStatus === 'available' ? metrics.outputTokens : 'unavailable'}`,
    `- Total tokens: ${metrics.tokenStatus === 'available' ? metrics.totalTokens : 'unavailable'}`,
    `- Token data: ${metrics.tokenStatus}`,
    `- Estimated cost: ${report.cost.amount === undefined ? 'unavailable' : `${report.cost.amount} USD`}`,
    `- Average estimated cost: ${metrics.averageEstimatedCost === undefined ? 'unavailable' : `${metrics.averageEstimatedCost} USD`}`,
    `- Cost data: ${report.cost.status}`,
    `- Budget gate: ${report.budgetGate.status}${report.budgetGate.limit === undefined ? '' : ` (limit ${report.budgetGate.limit} USD)`}`,
    `- Total latency: ${metrics.totalLatencyMs.toFixed(2)} ms`,
    `- Average latency: ${metrics.averageLatencyMs.toFixed(2)} ms`,
    '',
    '## Cases',
    '',
    '| Case | Status | Latency | Criterion | Error |',
    '| --- | --- | ---: | --- | --- |',
  ];
  for (const result of report.results) {
    lines.push(
      `| ${result.caseId} | ${result.status} | ${result.latencyMs.toFixed(2)} ms | ${result.criterionEvaluation?.explanation ?? ''} | ${result.error ?? ''} |`,
    );
  }
  return `${lines.join('\n')}\n`;
}

export async function writeEvaluationReports(
  report: EvaluationReport,
  reportsDirectory: string,
  identification?: string,
): Promise<void> {
  await mkdir(reportsDirectory, { recursive: true });
  const reportToWrite = identification
    ? { provider: identification, ...report }
    : report;
  await writeFile(
    resolve(reportsDirectory, 'report.json'),
    `${JSON.stringify(reportToWrite, null, 2)}\n`,
    'utf8',
  );
  await writeFile(
    resolve(reportsDirectory, 'report.md'),
    formatReportMarkdown(report, identification),
    'utf8',
  );
}

export function printEvaluationSummary(
  report: EvaluationReport,
  reportLocation: string,
): void {
  console.log(`Evaluation dataset ${report.datasetVersion}`);
  console.log(
    `Executed: ${report.metrics.executed} | Passed: ${report.metrics.passed} | Failed: ${report.metrics.failed} | Errors: ${report.metrics.errors}`,
  );
  console.log(`Pass rate: ${(report.metrics.passRate * 100).toFixed(2)}%`);
  console.log(
    `Quality gate: ${report.qualityGate.passed ? 'passed' : 'failed'} (minimum ${(report.qualityGate.minPassRate * 100).toFixed(2)}%)`,
  );
  console.log(
    `Tokens: ${report.metrics.tokenStatus === 'available' ? `${report.metrics.inputTokens} input, ${report.metrics.outputTokens} output, ${report.metrics.totalTokens} total` : 'unavailable'}`,
  );
  console.log(
    `Cost: ${report.cost.status}${report.cost.amount === undefined ? '' : ` (${report.cost.amount} USD, average ${report.metrics.averageEstimatedCost} USD)`}`,
  );
  console.log(`Budget gate: ${report.budgetGate.status}`);
  console.log(
    `Reports: ${reportLocation}/report.json and ${reportLocation}/report.md`,
  );
}

export function evaluationFailed(report: EvaluationReport): boolean {
  return !report.qualityGate.passed || report.budgetGate.status === 'failed';
}
