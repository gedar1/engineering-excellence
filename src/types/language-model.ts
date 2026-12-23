export interface LanguageModelInput {
  question: string;
}

export interface LanguageModelOutput {
  answer: string;
  modelName: string;
}

export interface LanguageModel {
  generate(input: LanguageModelInput): LanguageModelOutput;
}
