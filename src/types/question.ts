export interface Question {
  question: string;
  answer: string;
}

export interface PersistedQuestion extends Question {
  id: number;
}
