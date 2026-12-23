import type { DatabaseSync } from 'node:sqlite';
import type {
  GeneratedQuestion,
  PersistedQuestion,
} from '../types/question.js';

interface QuestionRow {
  id: number;
  question: string;
  answer: string;
}

export class QuestionsRepository {
  constructor(private readonly database: DatabaseSync) {}

  insert(question: GeneratedQuestion): PersistedQuestion {
    const statement = this.database.prepare(
      'INSERT INTO questions (question, answer, model_name) VALUES (?, ?, ?)',
    );
    const result = statement.run(
      question.question,
      question.answer,
      question.modelName,
    );
    return {
      id: Number(result.lastInsertRowid),
      question: question.question,
      answer: question.answer,
    };
  }

  list(): PersistedQuestion[] {
    const rows = this.database
      .prepare('SELECT id, question, answer FROM questions ORDER BY id ASC')
      .all() as unknown as QuestionRow[];
    return rows;
  }
}
