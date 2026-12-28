import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { GeminiClient } from '../src/infrastructure/gemini-language-model.js';
import type { LanguageModel } from '../src/types/language-model.js';

describe('API', () => {
  let app: FastifyInstance;
  let databaseDirectory: string;

  beforeEach(async () => {
    databaseDirectory = await mkdtemp(join(tmpdir(), 'questions-'));
    app = buildApp({
      databasePath: join(databaseDirectory, 'questions.sqlite'),
    });
  });

  afterEach(async () => {
    await app.close();
    await rm(databaseDirectory, { recursive: true, force: true });
  });

  it('returns a healthy status', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('returns a simulated answer and persists the question', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/questions',
      payload: { question: 'What is Fastify?' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      question: 'What is Fastify?',
      answer: 'This is a simulated answer for the first iteration.',
    });

    const history = await app.inject({ method: 'GET', url: '/questions' });
    expect(history.statusCode).toBe(200);
    expect(history.json()).toEqual([
      {
        id: 1,
        question: 'What is Fastify?',
        answer: 'This is a simulated answer for the first iteration.',
      },
    ]);
  });

  it('uses an injected model without changing the HTTP response shape', async () => {
    const model: LanguageModel = {
      generate: () => ({
        answer: 'controlled answer',
        modelName: 'controlled',
      }),
    };
    await app.close();
    app = buildApp({
      databasePath: join(databaseDirectory, 'injected.sqlite'),
      languageModel: model,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/questions',
      payload: { question: 'controlled question' },
    });
    expect(response.json()).toEqual({
      question: 'controlled question',
      answer: 'controlled answer',
    });

    const history = await app.inject({ method: 'GET', url: '/questions' });
    expect(history.statusCode).toBe(200);
    expect(history.json()).toEqual([
      {
        id: 1,
        question: 'controlled question',
        answer: 'controlled answer',
      },
    ]);
  });

  it('selects Gemini only for explicit configuration and uses its configured model', async () => {
    const previousApiKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'local';
    let request: { model: string; contents: string } | undefined;
    const client: GeminiClient = {
      models: {
        generateContent: async (options) => {
          request = options;
          return { text: 'gemini answer' };
        },
      },
    };

    await app.close();
    app = buildApp({
      databasePath: join(databaseDirectory, 'gemini.sqlite'),
      config: {
        databasePath: 'ignored-by-test',
        host: '127.0.0.1',
        port: 3000,
        modelProvider: 'gemini',
        geminiModel: 'configured-model',
      },
      geminiClient: client,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/questions',
      payload: { question: 'configured question' },
    });

    expect(response.json()).toEqual({
      question: 'configured question',
      answer: 'gemini answer',
    });
    expect(request).toEqual({
      model: 'configured-model',
      contents: 'configured question',
    });

    if (previousApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousApiKey;
  });

  it('rejects malformed JSON with a client error', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/questions',
      headers: { 'content-type': 'application/json' },
      payload: '{"question":',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: 'INVALID_REQUEST',
      message: 'The request could not be processed',
    });
  });

  it('rejects unsupported content types with a client error', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/questions',
      headers: { 'content-type': 'text/plain' },
      payload: '{"question":"valid"}',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: 'INVALID_REQUEST',
      message: 'The request could not be processed',
    });
  });

  it('accepts the maximum question length', async () => {
    const question = 'a'.repeat(1000);
    const response = await app.inject({
      method: 'POST',
      url: '/questions',
      payload: { question },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().question).toBe(question);
  });

  it.each<[unknown, string]>([
    [{}, 'missing question'],
    [{ question: '' }, 'empty question'],
    [{ question: 42 }, 'wrong question type'],
    [{ question: 'valid', extra: true }, 'unknown property'],
    [{ question: 'a'.repeat(1001) }, 'question over maximum length'],
  ])('rejects %s (%s)', async (payload) => {
    const response = await app.inject({
      method: 'POST',
      url: '/questions',
      payload: payload as Record<string, unknown>,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: 'INVALID_REQUEST',
      message: 'The request could not be processed',
    });
  });
});
