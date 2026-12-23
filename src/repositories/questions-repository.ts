import type { DatabaseSync } from 'node:sqlite';
import type { PersistedQuestion, Question } from '../types/question.js';

interface QuestionRow {
  id: number;
  question: string;
  answer: string;
}

export class QuestionsRepository {
  constructor(private readonly database: DatabaseSync) {}

  insert(question: Question): PersistedQuestion {
    const statement = this.database.prepare(
      'INSERT INTO questions (question, answer) VALUES (?, ?)',
    );
    const result = statement.run(question.question, question.answer);
    return { id: Number(result.lastInsertRowid), ...question };
  }

  list(): PersistedQuestion[] {
    const rows = this.database
      .prepare(
        'SELECT id, question, answer FROM questions ORDER BY id ASC',
      )
      .all() as unknown as QuestionRow[];
    return rows;
  }
}
