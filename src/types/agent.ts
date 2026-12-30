import type { LanguageModel, LanguageModelOutput } from './language-model.js';

export interface ToolCall {
  id?: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolResult {
  success: boolean;
  output?: unknown;
  error?: string;
}

export interface Tool<
  TArguments extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly name: string;
  execute(
    call: ToolCall & { arguments: TArguments },
  ): ToolResult | Promise<ToolResult>;
}

export interface ToolRegistry {
  get(name: string): Tool | undefined;
  execute(call: ToolCall): ToolResult | Promise<ToolResult>;
  has(name: string): boolean;
}

export interface AgentModelInput {
  question: string;
  step: number;
  toolResults: ToolTurn[];
}

export type AgentDecision =
  { type: 'final'; answer: string } | { type: 'tool-call'; toolCall: ToolCall };

export interface ToolTurn {
  call: ToolCall;
  result: ToolResult;
}

export interface AgentModel {
  decide(input: AgentModelInput): AgentDecision | Promise<AgentDecision>;
}

export interface AgentTraceStep {
  step: number;
  tool?: string;
  durationMs?: number;
  result?: {
    success: boolean;
    error?: string;
  };
}

export type AgentStatus =
  'completed' | 'max_steps' | 'loop_detected' | 'tool_not_allowed' | 'error';

export interface AgentTrace {
  steps: AgentTraceStep[];
  sources: string[];
  finalStatus: AgentStatus;
}

export interface AgentResult {
  answer: string;
  sources: string[];
  trace: AgentTrace;
  status: AgentStatus;
}

export interface Agent {
  run(question: string): AgentResult | Promise<AgentResult>;
}

/** A provider can keep the existing question-answer API and also drive an agent. */
export type AgentLanguageModel = LanguageModel & AgentModel;

export type AgentLanguageModelOutput = LanguageModelOutput;
