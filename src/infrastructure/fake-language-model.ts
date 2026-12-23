import type {
  LanguageModel,
  LanguageModelInput,
  LanguageModelOutput,
} from '../types/language-model.js';

const SIMULATED_ANSWER = 'This is a simulated answer for the first iteration.';

export class FakeLanguageModel implements LanguageModel {
  generate(_input: LanguageModelInput): LanguageModelOutput {
    return {
      answer: SIMULATED_ANSWER,
      modelName: 'fake-language-model',
    };
  }
}
