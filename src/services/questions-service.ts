import type { QuestionsRepository } from '../repositories/questions-repository.js';
import type { LanguageModel } from '../types/language-model.js';
import type { PersistedQuestion, Question } from '../types/question.js';

export class QuestionsService {
  constructor(
    private readonly repository: QuestionsRepository,
    private readonly languageModel: LanguageModel,
  ) {}

  ask(question: string): Question | Promise<Question> {
    const generated = this.languageModel.generate({ question });
    if (generated instanceof Promise) {
      return generated.then((result) => this.persist(question, result));
    }
    return this.persist(question, generated);
  }

  private persist(
    question: string,
    generated: { answer: string; modelName: string },
  ): Question {
    this.repository.insert({
      question,
      answer: generated.answer,
      modelName: generated.modelName,
    });
    return { question, answer: generated.answer };
  }

  list(): PersistedQuestion[] {
    return this.repository.list();
  }
}
