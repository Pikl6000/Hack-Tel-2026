import { APICallError, NoObjectGeneratedError, Output, RetryError, type UserContent, generateText } from "ai";
import type { z } from "zod";
import { HttpError } from "../lib/http";
import { aiConfig, aiEnabled, chatModel, visionModel } from "./config";
import { recordUsage } from "./usage";

/**
 * The one way to get structured data from the model (#21). The result is
 * validated against a Zod schema (from packages/shared); invalid output, a
 * missing key, a timeout or a provider failure always end as a clear 503
 * HttpError, never as a crash or unvalidated JSON. Every call is usage-logged.
 */
export async function generateStructured<S extends z.ZodType>(options: {
  /** Groups the usage log, e.g. "test", "event-builder". */
  feature: string;
  schema: S;
  instructions: string;
  /** Text, or text and images (with `model: "vision"`). */
  prompt: string | UserContent;
  /** "vision" = AI_VISION_MODEL for prompts with images; default the chat model. */
  model?: "chat" | "vision";
  timeoutMs?: number;
  /** Reasoning models spend part of this before they write; keep it generous. */
  maxOutputTokens?: number;
  temperature?: number;
}): Promise<{ object: z.infer<S>; model: string; ms: number; usage: ReturnType<typeof recordUsage> }> {
  if (!aiEnabled()) throw new HttpError(503, "AI is not configured on this server");
  const timeoutMs = options.timeoutMs ?? 30_000;
  const model = options.model === "vision" ? aiConfig.visionModel : aiConfig.chatModel;
  const started = Date.now();
  try {
    const r = await generateText({
      model: options.model === "vision" ? visionModel() : chatModel(),
      instructions: options.instructions,
      messages: [{ role: "user", content: options.prompt }],
      output: Output.object({ schema: options.schema }),
      maxOutputTokens: options.maxOutputTokens ?? 2000,
      temperature: options.temperature ?? 0.3,
      timeout: timeoutMs,
      maxRetries: 1,
    });
    // Output.object already validated against the schema; parse again so transforms/defaults apply.
    const object = options.schema.parse(r.output) as z.infer<S>;
    const ms = Date.now() - started;
    return { object, model, ms, usage: recordUsage(options.feature, model, r.totalUsage, ms) };
  } catch (err) {
    const ms = Date.now() - started;
    recordUsage(options.feature, model, NoObjectGeneratedError.isInstance(err) ? err.usage : undefined, ms, false);
    throw toHttpError(err, timeoutMs);
  }
}

/** Maps any AI failure to a 503 with a message an organizer can act on. */
export function toHttpError(error: unknown, timeoutMs: number): HttpError {
  if (error instanceof HttpError) return error;
  // A RetryError wraps the last provider error and the whole request (user messages, tools): never log it whole.
  const err = RetryError.isInstance(error) ? error.lastError : error;
  const name = err instanceof Error ? err.name : "";
  if (name === "TimeoutError" || name === "AbortError" || /timed? ?out|aborted/i.test(String((err as Error)?.message))) {
    return new HttpError(503, `The AI service did not answer within ${Math.round(timeoutMs / 1000)} s, please try again`);
  }
  if (NoObjectGeneratedError.isInstance(err)) {
    console.warn("[ai] invalid structured output:", err.cause instanceof Error ? err.cause.message : err.message);
    return new HttpError(503, "The AI service returned data in an unexpected format, please try again");
  }
  if (APICallError.isInstance(err)) {
    console.error(`[ai] provider error ${err.statusCode}: ${err.message}`);
    if (err.statusCode === 401 || err.statusCode === 403) return new HttpError(503, "The AI service rejected the server's API key");
    if (err.statusCode === 429) return new HttpError(503, "The AI service is rate limited right now, please try again in a minute");
    return new HttpError(503, "The AI service is not available right now, please try again");
  }
  console.error(`[ai] unexpected error: ${err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 300) : "unknown"}`);
  return new HttpError(503, "The AI service is not available right now, please try again");
}
