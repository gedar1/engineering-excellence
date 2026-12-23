import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { FakeLanguageModel } from '../infrastructure/fake-language-model.js';
import { DEFAULT_MIN_PASS_RATE, evaluateDataset } from './runner.js';
import type { EvaluationDataset, EvaluationReport } from './types.js';

const projectRoot = process.cwd();
const datasetPath = resolve(projectRoot, 'eval/dataset.json');
const reportsDirectory = resolve(projectRoot, 'eval/reports');

function readMinPassRate(): number {
  const configured = process.env.EVAL_MIN_PASS_RATE;
  if (configured === undefined) {
    return DEFAULT_MIN_PASS_RATE;
  }

  if (configured.trim() === '') {
    throw new Error('EVAL_MIN_PASS_RATE must be a number between 0 and 1');
  }
  const minPassRate = Number(configured);
  if (!Number.isFinite(minPassRate) || minPassRate < 0 || minPassRate > 1) {
    throw new Error('EVAL_MIN_PASS_RATE must be a number between 0 and 1');
  }

  return minPassRate;
}

function formatReportMarkdown(report: EvaluationReport): string {
  const { metrics } = report;
  const lines = [
    '# Evaluation report',
    '',
    `Dataset version: ${report.datasetVersion}`,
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
    `- Total latency: ${metrics.totalLatencyMs.toFixed(2)} ms`,
    `- Average latency: ${metrics.averageLatencyMs.toFixed(2)} ms`,
    `- Cost: ${
      report.cost.status === 'unavailable'
        ? 'unavailable'
        : `${report.cost.amount ?? 0} ${report.cost.currency ?? ''}`.trim()
    }`,
    '',
    '## Cases',
    '',
    '| Case | Status | Latency | Error |',
    '| --- | --- | ---: | --- |',
  ];

  for (const result of report.results) {
    lines.push(
      `| ${result.caseId} | ${result.status} | ${result.latencyMs.toFixed(2)} ms | ${result.error ?? ''} |`,
    );
  }

  return `${lines.join('\n')}\n`;
}

async function main(): Promise<void> {
  const dataset = JSON.parse(
    await readFile(datasetPath, 'utf8'),
  ) as EvaluationDataset;
  const report = evaluateDataset(new FakeLanguageModel(), dataset, {
    minPassRate: readMinPassRate(),
  });

  await mkdir(reportsDirectory, { recursive: true });
  await writeFile(
    resolve(reportsDirectory, 'report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8',
  );
  await writeFile(
    resolve(reportsDirectory, 'report.md'),
    formatReportMarkdown(report),
    'utf8',
  );

  console.log(`Evaluation dataset ${report.datasetVersion}`);
  console.log(
    `Executed: ${report.metrics.executed} | Passed: ${report.metrics.passed} | Failed: ${report.metrics.failed} | Errors: ${report.metrics.errors}`,
  );
  console.log(`Pass rate: ${(report.metrics.passRate * 100).toFixed(2)}%`);
  console.log(
    `Quality gate: ${report.qualityGate.passed ? 'passed' : 'failed'} (minimum ${(report.qualityGate.minPassRate * 100).toFixed(2)}%)`,
  );
  console.log(
    `Latency: ${report.metrics.totalLatencyMs.toFixed(2)} ms total, ${report.metrics.averageLatencyMs.toFixed(2)} ms average`,
  );
  console.log(
    `Cost: ${report.cost.status === 'unavailable' ? 'unavailable' : 'configured'}`,
  );
  console.log('Reports: eval/reports/report.json and eval/reports/report.md');

  if (!report.qualityGate.passed) {
    process.exitCode = 1;
  }
}

await main();
