import Fastify, { type FastifyInstance } from 'fastify';
import type { FastifyError } from 'fastify';
import { questionsRoutes } from './routes/questions.js';
export function buildApp(): FastifyInstance {
  const app = Fastify({
    logger: false,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  app.get('/health', async () => ({ status: 'ok' }));
  app.register(questionsRoutes);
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
    app.log.error(error);
    return reply.status(500).send({
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
  });
  return app;
}
