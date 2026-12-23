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

export class FakeLanguageModel implements LanguageModel {
  generate(input: LanguageModelInput): LanguageModelOutput {
    return {
      answer: SIMULATED_ANSWER,
      modelName: 'fake-language-model',
      usage: estimateUsage(input),
    };
  }
}
