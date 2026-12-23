import type { Usage } from "./review.ts";

interface Price {
  input: number;
  output: number;
}

/**
 * US dollars per million tokens, from the AWS price list for us-east-1, checked 2026-12-23.
 * For Claude, only "global." models are listed: "us." and other regional versions cost 10% more.
 */
const PRICES: Record<string, (inputTokens: number) => Price> = {
  "minimax.minimax-m2.5": () => ({ input: 0.3, output: 1.2 }),
  "moonshotai.kimi-k2.5": () => ({ input: 0.6, output: 3 }),
  "zai.glm-5": () => ({ input: 1, output: 3.2 }),
  "global.anthropic.claude-haiku-5-5": (inputTokens) =>
    inputTokens > 100_000 ? { input: 0.5, output: 2.5 } : { input: 0.1, output: 0.5 },
  "global.anthropic.claude-sonnet-5-6": () => ({ input: 2, output: 10 }),
  "global.anthropic.claude-opus-5-6": () => ({ input: 4, output: 20 }),
};

/** Returns null for a model without a known price, rather than a wrong number. */
export function estimateCost(model: string, calls: Usage[]): number | null {
  const priceFor = PRICES[model];
  if (!priceFor) return null;
  return calls.reduce((total, { inputTokens, outputTokens }) => {
    const price = priceFor(inputTokens);
    return total + (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
  }, 0);
}
