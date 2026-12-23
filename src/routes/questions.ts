import type { FastifyPluginAsync } from 'fastify';
interface QuestionBody {
  question: string;
}
export const questionsRoutes: FastifyPluginAsync = async (app) => {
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
    async (request) => ({
      question: request.body.question,
      answer: 'This is a simulated answer for the first iteration.',
    }),
  );
};
