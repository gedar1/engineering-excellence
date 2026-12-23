import type { QuestionsRepository } from '../repositories/questions-repository.js';
import type { PersistedQuestion, Question } from '../types/question.js';

const SIMULATED_ANSWER = 'This is a simulated answer for the first iteration.';

export class QuestionsService {
  constructor(private readonly repository: QuestionsRepository) {}

  ask(question: string): Question {
    const result = { question, answer: SIMULATED_ANSWER };
    this.repository.insert(result);
    return result;
  }

  list(): PersistedQuestion[] {
    return this.repository.list();
  }
}
