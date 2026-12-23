import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Database } from '../src/infrastructure/database.js';
import { QuestionsRepository } from '../src/repositories/questions-repository.js';
import { QuestionsService } from '../src/services/questions-service.js';
import type { LanguageModel } from '../src/types/language-model.js';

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
    repository.insert({
      question: 'first',
      answer: 'answer 1',
      modelName: 'test',
    });
    repository.insert({
      question: 'second',
      answer: 'answer 2',
      modelName: 'test',
    });

    expect(repository.list()).toEqual([
      { id: 1, question: 'first', answer: 'answer 1' },
      { id: 2, question: 'second', answer: 'answer 2' },
    ]);
  });

  it('keeps persisted questions after reopening the database', () => {
    const path = join(directory, 'questions.sqlite');
    const repository = new QuestionsRepository(database.db);
    repository.insert({
      question: 'reopen me',
      answer: 'saved',
      modelName: 'test',
    });
    database.close();

    database = new Database(path);
    expect(new QuestionsRepository(database.db).list()).toEqual([
      { id: 1, question: 'reopen me', answer: 'saved' },
    ]);
  });

  it('injects the model and persists its generated answer and name', () => {
    const model: LanguageModel = {
      generate: (input) => ({
        answer: `generated for ${input.question}`,
        modelName: 'controlled-model',
      }),
    };
    const service = new QuestionsService(
      new QuestionsRepository(database.db),
      model,
    );

    expect(service.ask('What is Fastify?')).toEqual({
      question: 'What is Fastify?',
      answer: 'generated for What is Fastify?',
    });
    expect(service.list()).toEqual([
      {
        id: 1,
        question: 'What is Fastify?',
        answer: 'generated for What is Fastify?',
      },
    ]);
    expect(
      database.db.prepare('SELECT model_name FROM questions').all(),
    ).toEqual([{ model_name: 'controlled-model' }]);
  });

  it('adds model_name when reopening an old schema', () => {
    const path = join(directory, 'questions.sqlite');
    database.db.exec(
      'DROP TABLE questions; CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, question TEXT NOT NULL, answer TEXT NOT NULL);',
    );
    database.db
      .prepare('INSERT INTO questions (question, answer) VALUES (?, ?)')
      .run('legacy', 'saved');
    database.close();

    database = new Database(path);
    const repository = new QuestionsRepository(database.db);
    repository.insert({
      question: 'legacy',
      answer: 'saved',
      modelName: 'new-model',
    });

    expect(database.db.prepare('PRAGMA table_info(questions)').all()).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'model_name' })]),
    );
    expect(repository.list()).toEqual([
      { id: 1, question: 'legacy', answer: 'saved' },
      { id: 2, question: 'legacy', answer: 'saved' },
    ]);
  });
});
