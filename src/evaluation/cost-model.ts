import type { TokenUsage } from '../types/language-model.js';
import type { EvaluationCost } from './types.js';

export const COST_UNIT = 'USD_PER_1K_TOKENS' as const;

type ModelPricing = {
  inputPricePer1KTokens: number;
  outputPricePer1KTokens: number;
};

export function isValidTokenUsage(
  usage: TokenUsage | undefined,
): usage is TokenUsage {
  if (!usage) return false;
  const values = [usage.inputTokens, usage.outputTokens, usage.totalTokens];
  return (
    (usage.source === 'estimated' || usage.source === 'provider') &&
    values.every((value) => Number.isInteger(value) && value >= 0) &&
    usage.totalTokens === usage.inputTokens + usage.outputTokens
  );
}

export class CostModel {
  private readonly pricing: ReadonlyMap<string, ModelPricing>;

  constructor(pricing: Record<string, ModelPricing>) {
    for (const [modelName, prices] of Object.entries(pricing)) {
      if (
        !Number.isFinite(prices.inputPricePer1KTokens) ||
        prices.inputPricePer1KTokens < 0 ||
        !Number.isFinite(prices.outputPricePer1KTokens) ||
        prices.outputPricePer1KTokens < 0
      ) {
        throw new Error(`Invalid pricing for model ${modelName}`);
      }
    }
    this.pricing = new Map(Object.entries(pricing));
  }

  estimate(modelName: string, usage?: TokenUsage): EvaluationCost {
    const prices = this.pricing.get(modelName);
    if (!prices || !isValidTokenUsage(usage)) {
      return { status: 'unavailable' };
    }

    const amount =
      (usage.inputTokens / 1000) * prices.inputPricePer1KTokens +
      (usage.outputTokens / 1000) * prices.outputPricePer1KTokens;
    return {
      status: 'configured',
      amount,
      currency: 'USD',
      unit: COST_UNIT,
    };
  }
}

export type { ModelPricing };
