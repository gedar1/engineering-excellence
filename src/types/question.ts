export interface Question {
  question: string;
  answer: string;
}

export interface GeneratedQuestion extends Question {
  modelName: string;
}

export interface PersistedQuestion extends Question {
  id: number;
}
