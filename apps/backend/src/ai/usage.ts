import type { AiUsageResponse, AiUsageTotals } from "@hacktel/shared";
import { aiConfig } from "./config";

/**
 * Token and cost log of every AI call (#21). Each call prints one line, and
 * totals per feature are kept in memory since the backend started
 * (GET /api/ai/usage). Cost is an estimate from AI_PRICE_INPUT_PER_1M /
 * AI_PRICE_OUTPUT_PER_1M and stays 0 when no prices are configured.
 */

type Usage = { inputTokens?: number; outputTokens?: number; outputTokenDetails?: { reasoningTokens?: number } } | undefined;

const startedAt = new Date().toISOString();
const totals = new Map<string, AiUsageTotals>();

const cost = (input: number, output: number) =>
  (input * aiConfig.priceInputPer1M + output * aiConfig.priceOutputPer1M) / 1_000_000;

/** Records one call. `feature` groups the totals, e.g. "chat", "chat-summary", "embeddings", "test". */
export function recordUsage(feature: string, model: string, usage: Usage, ms: number, ok = true) {
  const input = usage?.inputTokens ?? 0;
  const output = usage?.outputTokens ?? 0;
  const reasoning = usage?.outputTokenDetails?.reasoningTokens ?? 0;
  const usd = cost(input, output);
  const t = totals.get(feature) ?? { feature, calls: 0, failed: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, totalMs: 0 };
  t.calls += 1;
  if (!ok) t.failed += 1;
  t.inputTokens += input;
  t.outputTokens += output;
  t.costUsd += usd;
  t.totalMs += ms;
  totals.set(feature, t);
  console.log(
    `[ai] ${feature} ${model} ${ok ? "ok" : "failed"} ${ms} ms · in ${input} · out ${output}` +
      (reasoning ? ` (reasoning ${reasoning})` : "") +
      (usd ? ` · $${usd.toFixed(5)}` : ""),
  );
  return { inputTokens: input, outputTokens: output, costUsd: usd };
}

export function usageReport(): AiUsageResponse {
  const features = [...totals.values()].map((t) => ({ ...t, costUsd: Number(t.costUsd.toFixed(6)) }));
  const sum = (k: "calls" | "failed" | "inputTokens" | "outputTokens" | "costUsd") => features.reduce((a, t) => a + t[k], 0);
  return {
    since: startedAt,
    pricesConfigured: Boolean(aiConfig.priceInputPer1M || aiConfig.priceOutputPer1M),
    total: { calls: sum("calls"), failed: sum("failed"), inputTokens: sum("inputTokens"), outputTokens: sum("outputTokens"), costUsd: Number(sum("costUsd").toFixed(6)) },
    features,
  };
}
