import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { FakeLanguageModel } from '../infrastructure/fake-language-model.js';
import {
  agentEvaluationFailed,
  evaluateAgentDataset,
  printAgentEvaluationSummary,
  readAgentDataset,
  writeAgentEvaluationReport,
} from './agent-runner.js';
import {
  evaluateFromDataset,
  evaluationFailed,
  printEvaluationSummary,
  writeEvaluationReports,
} from './reporting.js';

const projectRoot = process.cwd();
const sourceProjectRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../..',
);
const reportsDirectory = resolve(projectRoot, 'eval/reports');
const report = await evaluateFromDataset(new FakeLanguageModel());

await writeEvaluationReports(report, reportsDirectory);
printEvaluationSummary(report, 'eval/reports');

const agentDataset = await readAgentDataset(
  resolve(sourceProjectRoot, 'eval/agent-dataset.json'),
);
const agentReport = await evaluateAgentDataset(agentDataset, {
  knowledgeRoot: resolve(sourceProjectRoot, 'knowledge'),
});
await writeAgentEvaluationReport(agentReport, reportsDirectory);
printAgentEvaluationSummary(agentReport, 'eval/reports');

if (evaluationFailed(report) || agentEvaluationFailed(agentReport)) {
  process.exitCode = 1;
}
