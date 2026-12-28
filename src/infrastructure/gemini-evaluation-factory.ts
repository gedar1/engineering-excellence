import {
  GeminiLanguageModel,
  type GeminiClient,
} from './gemini-language-model.js';

const VALID_GEMINI_MODEL = /^gemini-[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function createGeminiEvaluationModel(
  environment: NodeJS.ProcessEnv = process.env,
  client?: GeminiClient,
): GeminiLanguageModel {
  if (environment.MODEL_PROVIDER?.trim() !== 'gemini') {
    throw new Error('MODEL_PROVIDER must be set to gemini for eval:gemini');
  }
  if (!environment.GEMINI_API_KEY?.trim()) {
    throw new Error('GEMINI_API_KEY is required for eval:gemini');
  }
  const model = environment.GEMINI_MODEL?.trim();
  if (!model || !VALID_GEMINI_MODEL.test(model)) {
    throw new Error(
      'GEMINI_MODEL must be a valid Gemini model name for eval:gemini',
    );
  }
  return GeminiLanguageModel.fromEnvironment(environment, model, client);
}
