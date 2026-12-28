import { resolve } from 'node:path';

import { FakeLanguageModel } from '../infrastructure/fake-language-model.js';
import {
  evaluateFromDataset,
  evaluationFailed,
  printEvaluationSummary,
  writeEvaluationReports,
} from './reporting.js';

const reportsDirectory = resolve(process.cwd(), 'eval/reports');
const report = await evaluateFromDataset(new FakeLanguageModel());

await writeEvaluationReports(report, reportsDirectory);
printEvaluationSummary(report, 'eval/reports');

if (evaluationFailed(report)) process.exitCode = 1;
