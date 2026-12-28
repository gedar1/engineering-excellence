import { resolve } from 'node:path';

import { createGeminiEvaluationModel } from '../infrastructure/gemini-evaluation-factory.js';
import {
  evaluateFromDataset,
  geminiDatasetPath,
  evaluationFailed,
  printEvaluationSummary,
  writeEvaluationReports,
} from './reporting.js';

const reportsDirectory = resolve(process.cwd(), 'eval/reports/gemini');

try {
  const model = createGeminiEvaluationModel();
  const report = await evaluateFromDataset(model, geminiDatasetPath);
  await writeEvaluationReports(report, reportsDirectory, 'Gemini');
  printEvaluationSummary(report, 'eval/reports/gemini');
  if (evaluationFailed(report)) process.exitCode = 1;
} catch (error: unknown) {
  console.error(
    error instanceof Error ? error.message : 'Gemini evaluation failed',
  );
  process.exitCode = 1;
}
