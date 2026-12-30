import { win32 } from 'node:path';
import type {
  Agent,
  AgentDecision,
  AgentModel,
  AgentModelInput,
  AgentResult,
  AgentTrace,
  AgentTraceStep,
  ToolCall,
  ToolRegistry,
  ToolResult,
  ToolTurn,
} from '../types/agent.js';

const DEFAULT_MAX_STEPS = 3;
const ABSOLUTE_MAX_STEPS = 10;
const FALLBACK_ANSWER = 'The agent stopped before producing a final answer.';

type KnowledgeAgentOptions = {
  model: AgentModel;
  toolRegistry: ToolRegistry;
  maxSteps?: number;
};

function safeCallKey(call: ToolCall): string {
  try {
    return JSON.stringify({ name: call.name, arguments: call.arguments });
  } catch {
    return `${call.name}:invalid-arguments`;
  }
}

function sanitizeResult(result: ToolResult): AgentTraceStep['result'] {
  return result.success
    ? { success: true }
    : { success: false, error: 'tool_failed' };
}

function isSafeSource(source: string): boolean {
  return (
    source.length > 0 &&
    !source.startsWith('/') &&
    !source.startsWith('\\\\') &&
    !win32.isAbsolute(source) &&
    !/^[A-Za-z]:/u.test(source) &&
    !source.split(/[\\/]/u).some((segment) => segment === '..')
  );
}

function sourcesFrom(result: ToolResult): string[] {
  if (
    !result.success ||
    typeof result.output !== 'object' ||
    result.output === null
  )
    return [];
  const documents = (result.output as { documents?: unknown }).documents;
  if (!Array.isArray(documents)) return [];
  return documents.flatMap((document) => {
    if (
      typeof document !== 'object' ||
      document === null ||
      typeof (document as { path?: unknown }).path !== 'string'
    ) {
      return [];
    }
    const source = (document as { path: string }).path;
    return isSafeSource(source) ? [source] : [];
  });
}

function markAsUntrusted(result: ToolResult): ToolResult {
  if (!result.success) return result;
  return {
    ...result,
    output: { untrustedData: result.output },
  };
}

export class KnowledgeAgent implements Agent {
  private readonly model: AgentModel;
  private readonly toolRegistry: ToolRegistry;
  private readonly maxSteps: number;

  constructor(options: KnowledgeAgentOptions);
  constructor(
    model: AgentModel,
    toolRegistry: ToolRegistry,
    options?: { maxSteps?: number },
  );
  constructor(
    optionsOrModel: KnowledgeAgentOptions | AgentModel,
    registry?: ToolRegistry,
    options?: { maxSteps?: number },
  ) {
    if ('model' in optionsOrModel) {
      this.model = optionsOrModel.model;
      this.toolRegistry = optionsOrModel.toolRegistry;
      this.maxSteps = normalizeMaxSteps(optionsOrModel.maxSteps);
    } else {
      this.model = optionsOrModel;
      this.toolRegistry = registry as ToolRegistry;
      this.maxSteps = normalizeMaxSteps(options?.maxSteps);
    }
  }

  async run(question: string): Promise<AgentResult> {
    const trace: AgentTrace = {
      steps: [],
      sources: [],
      finalStatus: 'max_steps',
    };
    const toolResults: ToolTurn[] = [];
    const calledTools = new Set<string>();
    let answer = FALLBACK_ANSWER;

    for (let step = 1; step <= this.maxSteps; step += 1) {
      let decision: AgentDecision;
      try {
        const input: AgentModelInput = { question, step, toolResults };
        decision = await this.model.decide(input);
      } catch {
        trace.steps.push({
          step,
          result: { success: false, error: 'model_error' },
        });
        trace.finalStatus = 'error';
        return this.result(answer, trace);
      }

      if (decision.type === 'final') {
        answer = decision.answer;
        trace.steps.push({ step });
        trace.finalStatus = 'completed';
        return this.result(answer, trace);
      }

      const call = decision.toolCall;
      const callKey = safeCallKey(call);
      if (calledTools.has(callKey)) {
        trace.steps.push({
          step,
          tool: call.name,
          result: { success: false, error: 'loop_detected' },
        });
        trace.finalStatus = 'loop_detected';
        return this.result(answer, trace);
      }
      calledTools.add(callKey);

      if (!this.toolRegistry.has(call.name)) {
        trace.steps.push({
          step,
          tool: call.name,
          result: { success: false, error: 'tool_not_allowed' },
        });
        trace.finalStatus = 'tool_not_allowed';
        return this.result(answer, trace);
      }

      const started = performance.now();
      let toolResult: ToolResult;
      try {
        toolResult = await this.toolRegistry.execute(call);
      } catch {
        toolResult = { success: false, error: 'tool_failed' };
      }
      const durationMs = Math.max(0, Math.round(performance.now() - started));
      trace.steps.push({
        step,
        tool: call.name,
        durationMs,
        result: sanitizeResult(toolResult),
      });
      for (const source of sourcesFrom(toolResult)) {
        if (!trace.sources.includes(source)) trace.sources.push(source);
      }
      toolResults.push({ call, result: markAsUntrusted(toolResult) });

      if (step === this.maxSteps) {
        trace.finalStatus = 'max_steps';
        return this.result(answer, trace);
      }
    }

    return this.result(answer, trace);
  }

  private result(answer: string, trace: AgentTrace): AgentResult {
    return {
      answer,
      sources: [...trace.sources],
      trace,
      status: trace.finalStatus,
    };
  }
}

function normalizeMaxSteps(maxSteps: number | undefined): number {
  if (maxSteps === undefined) return DEFAULT_MAX_STEPS;
  if (!Number.isFinite(maxSteps) || maxSteps < 0) return DEFAULT_MAX_STEPS;
  return Math.min(Math.floor(maxSteps), ABSOLUTE_MAX_STEPS);
}
