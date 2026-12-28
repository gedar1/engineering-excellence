export interface LanguageModelInput {
  question: string;
}

export type TokenUsageSource = 'estimated' | 'provider';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  source: TokenUsageSource;
}

export interface LanguageModelOutput {
  answer: string;
  modelName: string;
  /** Optional so existing providers can add usage without breaking this contract. */
  usage?: TokenUsage;
  latencyMs?: number;
}

export interface LanguageModel {
  generate(
    input: LanguageModelInput,
  ): LanguageModelOutput | Promise<LanguageModelOutput>;
}
