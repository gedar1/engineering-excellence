import type { FastifyPluginAsync } from 'fastify';
import type { QuestionsService } from '../services/questions-service.js';

interface QuestionBody {
  question: string;
}

interface QuestionsRouteOptions {
  service: QuestionsService;
}

export const questionsRoutes: FastifyPluginAsync<
  QuestionsRouteOptions
> = async (app, options) => {
  app.post<{ Body: QuestionBody }>(
    '/questions',
    {
      schema: {
        body: {
          type: 'object',
          required: ['question'],
          additionalProperties: false,
          properties: {
            question: { type: 'string', minLength: 1, maxLength: 1000 },
          },
        },
      },
    },
    async (request) => options.service.ask(request.body.question),
  );

  app.get('/questions', async () => options.service.list());
};
