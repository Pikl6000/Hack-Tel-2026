import { z } from "zod";

/**
 * Organizer AI endpoints (#21, docs/AI_CHAT.md "AI infrastructure").
 * Every structured AI result is described by a Zod schema here and validated on
 * the server before it is returned, so the frontend can trust its shape.
 */

/** POST /api/ai/test: a cheap end-to-end check that the provider returns valid structured JSON. */
export const AiTestInput = z.object({
  topic: z.string().trim().min(2).max(200).default("zero trust security"),
});
export type AiTestRequest = z.infer<typeof AiTestInput>;

/** What the model must return for the test: a talk idea for the event. */
export const AiTalkIdeaSchema = z.object({
  title: z.string().min(1).max(160),
  abstract: z.string().min(1).max(1000),
  tags: z.array(z.string().min(1).max(40)).min(1).max(5),
  durationMinutes: z.number().int().min(10).max(120),
});
export type AiTalkIdea = z.infer<typeof AiTalkIdeaSchema>;

export type AiCallUsage = { inputTokens: number; outputTokens: number; costUsd: number };

export type AiTestResponse = { result: AiTalkIdea; model: string; ms: number; usage: AiCallUsage };

export type AiUsageTotals = {
  feature: string;
  calls: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  totalMs: number;
};

/** GET /api/ai/usage: totals since the backend started (kept in memory). */
export type AiUsageResponse = {
  since: string;
  /** False = AI_PRICE_* not set, costUsd stays 0. */
  pricesConfigured: boolean;
  total: Omit<AiUsageTotals, "feature" | "totalMs">;
  features: AiUsageTotals[];
};

/** POST /api/sessions/:id/slides-summary: on-demand AI summary of a session's slides (never stored). */
export const SlidesSummaryInput = z.object({
  locale: z.enum(["en", "sk"]).default("en"),
});
export type SlidesSummaryRequest = z.infer<typeof SlidesSummaryInput>;

export const SlidesSummarySchema = z.object({
  summary: z.string().min(1).max(1500),
  keyPoints: z.array(z.string().min(1).max(300)).min(1).max(6),
});
export type SlidesSummary = z.infer<typeof SlidesSummarySchema>;

export type SlidesSummaryResponse = {
  sessionId: string;
  result: SlidesSummary;
  model: string;
  ms: number;
};
