import Fastify, { type FastifyInstance } from 'fastify';
import type { FastifyError } from 'fastify';
import { config as defaultConfig, type AppConfig } from './config.js';
import { Database } from './infrastructure/database.js';
import { FakeLanguageModel } from './infrastructure/fake-language-model.js';
import { GeminiLanguageModel } from './infrastructure/gemini-language-model.js';
import type { GeminiClient } from './infrastructure/gemini-language-model.js';
import { QuestionsRepository } from './repositories/questions-repository.js';
import { questionsRoutes } from './routes/questions.js';
import { QuestionsService } from './services/questions-service.js';
import type { LanguageModel } from './types/language-model.js';

export interface BuildAppOptions {
  config?: AppConfig;
  databasePath?: string;
  languageModel?: LanguageModel;
  geminiClient?: GeminiClient;
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({
    logger: false,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  const appConfig = options.config ?? defaultConfig;
  const database = new Database(options.databasePath ?? appConfig.databasePath);
  const languageModel =
    options.languageModel ??
    (appConfig.modelProvider === 'gemini'
      ? GeminiLanguageModel.fromEnvironment(
          process.env,
          appConfig.geminiModel,
          options.geminiClient,
        )
      : new FakeLanguageModel());
  const service = new QuestionsService(
    new QuestionsRepository(database.db),
    languageModel,
  );

  app.get('/health', async () => ({ status: 'ok' }));
  app.register(questionsRoutes, { service });
  app.addHook('onClose', () => database.close());
  app.setErrorHandler((error, _request, reply) => {
    const fastifyError = error as FastifyError;
    if (
      fastifyError.validation ||
      (fastifyError.statusCode !== undefined &&
        fastifyError.statusCode >= 400 &&
        fastifyError.statusCode < 500)
    ) {
      return reply.status(fastifyError.statusCode ?? 400).send({
        error: 'INVALID_REQUEST',
        message: 'The request could not be processed',
      });
    }
    return reply.status(500).send({
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
  });
  return app;
}
