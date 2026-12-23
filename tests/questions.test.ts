import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Database } from '../src/infrastructure/database.js';
import { QuestionsRepository } from '../src/repositories/questions-repository.js';
import { QuestionsService } from '../src/services/questions-service.js';

describe('questions persistence', () => {
  let directory: string;
  let database: Database;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'questions-'));
    database = new Database(join(directory, 'questions.sqlite'));
  });

  afterEach(async () => {
    database.close();
    await rm(directory, { recursive: true, force: true });
  });

  it('inserts and lists questions in insertion order', () => {
    const repository = new QuestionsRepository(database.db);
    repository.insert({ question: 'first', answer: 'answer 1' });
    repository.insert({ question: 'second', answer: 'answer 2' });

    expect(repository.list()).toEqual([
      { id: 1, question: 'first', answer: 'answer 1' },
      { id: 2, question: 'second', answer: 'answer 2' },
    ]);
  });

  it('keeps persisted questions after reopening the database', () => {
    const path = join(directory, 'questions.sqlite');
    const repository = new QuestionsRepository(database.db);
    repository.insert({ question: 'reopen me', answer: 'saved' });
    database.close();

    database = new Database(path);
    expect(new QuestionsRepository(database.db).list()).toEqual([
      { id: 1, question: 'reopen me', answer: 'saved' },
    ]);
  });

  it('returns the simulated answer while persisting through the repository', () => {
    const service = new QuestionsService(new QuestionsRepository(database.db));
    expect(service.ask('What is Fastify?')).toEqual({
      question: 'What is Fastify?',
      answer: 'This is a simulated answer for the first iteration.',
    });
    expect(service.list()).toHaveLength(1);
  });
});
