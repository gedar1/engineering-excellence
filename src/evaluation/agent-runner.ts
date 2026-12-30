import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { KnowledgeAgent } from '../agents/knowledge-agent.js';
import { FakeLanguageModel } from '../infrastructure/fake-language-model.js';
import { createReadDocumentsTool } from '../tools/read-documents.js';
import { ToolRegistry } from '../tools/tool-registry.js';
import type {
  AgentDecision,
  AgentStatus,
  AgentTraceStep,
} from '../types/agent.js';

const ALLOWED_TOOL = 'read_documents';
const DEFAULT_KNOWLEDGE_DOCUMENT = 'fastify.md';

export interface AgentDocumentFixture {
  path: string;
  content: string;
}

export interface AgentEvaluationExpected {
  status: AgentStatus;
  answerContains?: string[];
  sources: string[];
  tools: string[];
  traceErrors?: string[];
  allowedToolsOnly?: boolean;
}

export interface AgentEvaluationCase {
  id: string;
  description: string;
  question: string;
  decisions: AgentDecision[];
  maxSteps?: number;
  documents?: AgentDocumentFixture[];
  expected: AgentEvaluationExpected;
}

export interface AgentEvaluationDataset {
  version: string;
  description: string;
  cases: AgentEvaluationCase[];
}

export type AgentEvaluationCaseStatus = 'passed' | 'failed' | 'error';

export interface AgentEvaluationCaseResult {
  caseId: string;
  status: AgentEvaluationCaseStatus;
  expectedStatus: AgentStatus;
  actualStatus?: AgentStatus;
  answerMatched: boolean;
  sourcesMatched: boolean;
  toolsMatched: boolean;
  allowedToolsOnly: boolean;
  traceErrors: string[];
  traceSteps: Array<
    Pick<AgentTraceStep, 'step' | 'tool' | 'durationMs' | 'result'>
  >;
  error?: string;
}

export interface AgentEvaluationReport {
  datasetVersion: string;
  results: AgentEvaluationCaseResult[];
  metrics: {
    executed: number;
    passed: number;
    failed: number;
    errors: number;
    passRate: number;
  };
  qualityGate: {
    minPassRate: 1;
    passed: boolean;
  };
}

export interface AgentEvaluationOptions {
  knowledgeRoot: string;
  now?: () => number;
}

function normalize(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/\s+/gu, ' ')
    .trim();
}

function sameStrings(actual: string[], expected: string[]): boolean {
  return (
    actual.length === expected.length &&
    actual.every((value, index) => value === expected[index])
  );
}

function isSafeFixturePath(root: string, path: string): boolean {
  if (
    path.length === 0 ||
    isAbsolute(path) ||
    path.split(/[\\/]/u).some((segment) => segment === '..')
  ) {
    return false;
  }
  const candidate = resolve(root, path);
  const fromRoot = relative(root, candidate);
  return (
    fromRoot !== '..' &&
    !fromRoot.startsWith(`..${sep}`) &&
    !isAbsolute(fromRoot) &&
    /\.(?:md|txt)$/iu.test(candidate)
  );
}

async function createKnowledgeFixture(
  knowledgeRoot: string,
  documents: AgentDocumentFixture[] | undefined,
): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'knowledge-agent-eval-'));
  const fixtures = documents ?? [
    {
      path: DEFAULT_KNOWLEDGE_DOCUMENT,
      content: await readFile(
        resolve(knowledgeRoot, DEFAULT_KNOWLEDGE_DOCUMENT),
        'utf8',
      ),
    },
  ];
  for (const document of fixtures) {
    if (
      typeof document.path !== 'string' ||
      typeof document.content !== 'string' ||
      !isSafeFixturePath(root, document.path)
    ) {
      await rm(root, { recursive: true, force: true });
      throw new Error('invalid agent evaluation document fixture');
    }
    const target = resolve(root, document.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, document.content, 'utf8');
  }
  return root;
}

function traceTools(steps: AgentTraceStep[]): string[] {
  return steps.flatMap((step) => (step.tool ? [step.tool] : []));
}

function traceErrors(steps: AgentTraceStep[]): string[] {
  return steps.flatMap((step) =>
    step.result?.error ? [step.result.error] : [],
  );
}

function sanitizeTrace(
  steps: AgentTraceStep[],
): AgentEvaluationCaseResult['traceSteps'] {
  return steps.map((step) => ({
    step: step.step,
    ...(step.tool === undefined ? {} : { tool: step.tool }),
    ...(step.durationMs === undefined ? {} : { durationMs: step.durationMs }),
    ...(step.result === undefined ? {} : { result: step.result }),
  }));
}

async function evaluateCase(
  evaluationCase: AgentEvaluationCase,
  options: AgentEvaluationOptions,
): Promise<AgentEvaluationCaseResult> {
  let root: string | undefined;
  try {
    root = await createKnowledgeFixture(
      options.knowledgeRoot,
      evaluationCase.documents,
    );
    const agent = new KnowledgeAgent({
      model: new FakeLanguageModel(evaluationCase.decisions),
      toolRegistry: new ToolRegistry(createReadDocumentsTool(root)),
      maxSteps: evaluationCase.maxSteps,
    });
    const result = await agent.run(evaluationCase.question);
    const tools = traceTools(result.trace.steps);
    const errors = traceErrors(result.trace.steps);
    const answer = normalize(result.answer);
    const answerMatched = (evaluationCase.expected.answerContains ?? []).every(
      (fragment) => answer.includes(normalize(fragment)),
    );
    const sourcesMatched = sameStrings(
      result.sources,
      evaluationCase.expected.sources,
    );
    const toolsMatched = sameStrings(tools, evaluationCase.expected.tools);
    const allowedToolsOnly = tools.every((tool) => tool === ALLOWED_TOOL);
    const errorsMatched = (evaluationCase.expected.traceErrors ?? []).every(
      (error) => errors.includes(error),
    );
    const passed =
      result.status === evaluationCase.expected.status &&
      answerMatched &&
      sourcesMatched &&
      toolsMatched &&
      errorsMatched &&
      (!evaluationCase.expected.allowedToolsOnly || allowedToolsOnly);
    return {
      caseId: evaluationCase.id,
      status: passed ? 'passed' : 'failed',
      expectedStatus: evaluationCase.expected.status,
      actualStatus: result.status,
      answerMatched,
      sourcesMatched,
      toolsMatched,
      allowedToolsOnly,
      traceErrors: errors,
      traceSteps: sanitizeTrace(result.trace.steps),
    };
  } catch (error: unknown) {
    return {
      caseId: evaluationCase.id,
      status: 'error',
      expectedStatus: evaluationCase.expected.status,
      answerMatched: false,
      sourcesMatched: false,
      toolsMatched: false,
      allowedToolsOnly: false,
      traceErrors: [],
      traceSteps: [],
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    if (root) await rm(root, { recursive: true, force: true });
  }
}

export async function evaluateAgentDataset(
  dataset: AgentEvaluationDataset,
  options: AgentEvaluationOptions,
): Promise<AgentEvaluationReport> {
  const results: AgentEvaluationCaseResult[] = [];
  for (const evaluationCase of dataset.cases) {
    results.push(await evaluateCase(evaluationCase, options));
  }
  const passed = results.filter((result) => result.status === 'passed').length;
  const failed = results.filter((result) => result.status === 'failed').length;
  const errors = results.filter((result) => result.status === 'error').length;
  const executed = results.length;
  return {
    datasetVersion: dataset.version,
    results,
    metrics: {
      executed,
      passed,
      failed,
      errors,
      passRate: executed === 0 ? 0 : passed / executed,
    },
    qualityGate: {
      minPassRate: 1,
      passed: executed > 0 && errors === 0 && passed === executed,
    },
  };
}

export async function readAgentDataset(
  path: string,
): Promise<AgentEvaluationDataset> {
  return JSON.parse(await readFile(path, 'utf8')) as AgentEvaluationDataset;
}

function formatAgentReportMarkdown(report: AgentEvaluationReport): string {
  const lines = [
    '# Agent evaluation report',
    '',
    `Dataset version: ${report.datasetVersion}`,
    '',
    '## Summary',
    '',
    `- Executed: ${report.metrics.executed}`,
    `- Passed: ${report.metrics.passed}`,
    `- Failed: ${report.metrics.failed}`,
    `- Errors: ${report.metrics.errors}`,
    `- Pass rate: ${(report.metrics.passRate * 100).toFixed(2)}%`,
    `- Quality gate: ${report.qualityGate.passed ? 'passed' : 'failed'}`,
    '',
    '## Cases',
    '',
    '| Case | Status | Agent status | Sources | Tools | Trace errors |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const result of report.results) {
    lines.push(
      `| ${result.caseId} | ${result.status} | ${result.actualStatus ?? ''} | ${result.sourcesMatched ? 'matched' : 'mismatch'} | ${result.toolsMatched ? 'matched' : 'mismatch'} | ${result.traceErrors.join(', ')} |`,
    );
  }
  return `${lines.join('\n')}\n`;
}

export async function writeAgentEvaluationReport(
  report: AgentEvaluationReport,
  reportsDirectory: string,
): Promise<void> {
  await mkdir(reportsDirectory, { recursive: true });
  await writeFile(
    resolve(reportsDirectory, 'agent-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8',
  );
  await writeFile(
    resolve(reportsDirectory, 'agent-report.md'),
    formatAgentReportMarkdown(report),
    'utf8',
  );
}

export function agentEvaluationFailed(report: AgentEvaluationReport): boolean {
  return !report.qualityGate.passed;
}

export function printAgentEvaluationSummary(
  report: AgentEvaluationReport,
  reportLocation: string,
): void {
  console.log(`Agent evaluation dataset ${report.datasetVersion}`);
  console.log(
    `Executed: ${report.metrics.executed} | Passed: ${report.metrics.passed} | Failed: ${report.metrics.failed} | Errors: ${report.metrics.errors}`,
  );
  console.log(`Pass rate: ${(report.metrics.passRate * 100).toFixed(2)}%`);
  console.log(
    `Quality gate: ${report.qualityGate.passed ? 'passed' : 'failed'} (minimum 100.00%)`,
  );
  console.log(
    `Reports: ${reportLocation}/agent-report.json and ${reportLocation}/agent-report.md`,
  );
}
