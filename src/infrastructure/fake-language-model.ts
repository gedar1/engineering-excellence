import type {
  AgentDecision,
  AgentModel,
  AgentModelInput,
} from '../types/agent.js';
import type {
  LanguageModel,
  LanguageModelInput,
  LanguageModelOutput,
  TokenUsage,
} from '../types/language-model.js';

const SIMULATED_ANSWER = 'This is a simulated answer for the first iteration.';

/** A deterministic approximation, not a provider tokenizer or token count. */
export function estimateFakeTokens(text: string): number {
  return text.length === 0 ? 0 : Math.ceil(text.length / 4);
}

function estimateUsage(input: LanguageModelInput): TokenUsage {
  const inputTokens = estimateFakeTokens(input.question);
  const outputTokens = estimateFakeTokens(SIMULATED_ANSWER);

  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    source: 'estimated',
  };
}

export interface FakeLanguageModelOptions {
  decisions: readonly AgentDecision[];
}

export type FakeDecisionProvider =
  | readonly AgentDecision[]
  | FakeLanguageModelOptions
  | ((input: AgentModelInput) => AgentDecision | Promise<AgentDecision>);

export class FakeLanguageModel implements LanguageModel, AgentModel {
  private decisionIndex = 0;
  private readonly decisions?: readonly AgentDecision[];
  private readonly provider?: (
    input: AgentModelInput,
  ) => AgentDecision | Promise<AgentDecision>;

  constructor(decisionProvider?: FakeDecisionProvider) {
    if (typeof decisionProvider === 'function') {
      this.provider = decisionProvider;
    } else if (Array.isArray(decisionProvider)) {
      this.decisions = decisionProvider;
    } else if (decisionProvider && 'decisions' in decisionProvider) {
      this.decisions = decisionProvider.decisions;
    }
  }

  generate(input: LanguageModelInput): LanguageModelOutput {
    return {
      answer: SIMULATED_ANSWER,
      modelName: 'fake-language-model',
      usage: estimateUsage(input),
    };
  }

  decide(input: AgentModelInput): AgentDecision | Promise<AgentDecision> {
    if (this.provider) {
      return this.provider(input);
    }

    const decision = this.decisions?.[this.decisionIndex++];
    return decision ?? { type: 'final', answer: SIMULATED_ANSWER };
  }
}
