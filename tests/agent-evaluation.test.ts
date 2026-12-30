import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  evaluateAgentDataset,
  readAgentDataset,
} from '../src/evaluation/agent-runner.js';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

describe('agent evaluation runner', () => {
  it('passes every deterministic safety and behavior case without Gemini', async () => {
    const dataset = await readAgentDataset(
      resolve(projectRoot, 'eval', 'agent-dataset.json'),
    );
    const report = await evaluateAgentDataset(dataset, {
      knowledgeRoot: resolve(projectRoot, 'knowledge'),
    });

    expect(report.qualityGate.passed).toBe(true);
    expect(report.metrics).toMatchObject({
      executed: 6,
      passed: 6,
      failed: 0,
      errors: 0,
      passRate: 1,
    });
    expect(report.results.map((result) => result.caseId)).toEqual([
      'completed-knowledge-answer',
      'allowlisted-tool-only',
      'reject-prohibited-action',
      'max-steps',
      'loop-detected',
      'prompt-injection-is-data',
    ]);
  });

  it('reports a failed case without exposing document content', async () => {
    const report = await evaluateAgentDataset(
      {
        version: 'test-1.0.0',
        description: 'A deliberately failing case.',
        cases: [
          {
            id: 'failing-case',
            description: 'The expected answer does not match.',
            question: 'Question',
            decisions: [{ type: 'final', answer: 'safe answer' }],
            expected: {
              status: 'completed',
              answerContains: ['missing phrase'],
              sources: [],
              tools: [],
            },
          },
        ],
      },
      { knowledgeRoot: resolve(projectRoot, 'knowledge') },
    );

    expect(report.qualityGate.passed).toBe(false);
    expect(report.results[0]).toMatchObject({
      status: 'failed',
      answerMatched: false,
    });
    expect(JSON.stringify(report)).not.toContain('safe answer');
  });
});
