import { describe, expect, it } from 'vitest';
import { FakeLanguageModel } from '../src/infrastructure/fake-language-model.js';
import type {
  AgentDecision,
  AgentModel,
  AgentModelInput,
} from '../src/types/agent.js';
import type { LanguageModel } from '../src/types/language-model.js';

describe('agent model contracts', () => {
  it('keeps LanguageModel.generate compatible while adding decisions', async () => {
    const decision: AgentDecision = { type: 'final', answer: 'done' };
    const model: AgentModel & LanguageModel = {
      decide: () => decision,
      generate: () => ({ answer: 'generated', modelName: 'test' }),
    };

    expect((await model.generate({ question: 'question' })).answer).toBe(
      'generated',
    );
    expect(
      model.decide({ question: 'question', step: 1, toolResults: [] }),
    ).toEqual(decision);
  });

  it('allows controlled fake decisions', async () => {
    const inputs: AgentModelInput[] = [];
    const model = new FakeLanguageModel((input) => {
      inputs.push(input);
      return { type: 'final', answer: 'controlled' };
    });

    expect(
      await model.decide({ question: 'question', step: 1, toolResults: [] }),
    ).toEqual({ type: 'final', answer: 'controlled' });
    expect(inputs[0]?.question).toBe('question');
  });
});
