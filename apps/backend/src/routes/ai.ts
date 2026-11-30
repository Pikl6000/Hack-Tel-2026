import { Hono } from "hono";
import { AiTalkIdeaSchema, AiTestInput, type AiTestResponse, type AiUsageResponse } from "@hacktel/shared";
import { createRateLimiter } from "../ai/rate-limit";
import { generateStructured } from "../ai/structured";
import { usageReport } from "../ai/usage";
import { parseJson, requireOrganizerOrAdmin } from "../lib/http";

/**
 * AI endpoints for organizers (#21, docs/AI_CHAT.md "AI infrastructure").
 *   POST /api/ai/test   { topic? } → validated talk idea + usage (end-to-end check)
 *   GET  /api/ai/usage             → token / cost totals since the backend started
 * Participants use the assistant at POST /api/chat instead.
 */
export const ai = new Hono();

const limit = createRateLimiter(10, 60_000);

ai.post("/test", async (c) => {
  const me = await requireOrganizerOrAdmin(c);
  const { topic } = await parseJson(c, AiTestInput);
  limit(me.id);
  const r = await generateStructured({
    feature: "test",
    schema: AiTalkIdeaSchema,
    instructions:
      "You help organizers plan a tech conference. Answer only with the requested JSON. Keep the abstract to two or three sentences.",
    prompt: `Propose one conference talk about: ${topic}`,
    timeoutMs: 30_000,
  });
  return c.json({ result: r.object, model: r.model, ms: r.ms, usage: r.usage } satisfies AiTestResponse);
});

ai.get("/usage", async (c) => {
  await requireOrganizerOrAdmin(c);
  return c.json(usageReport() satisfies AiUsageResponse);
});
