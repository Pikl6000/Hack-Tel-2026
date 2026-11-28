import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

/**
 * AI assistant settings (#23). Everything comes from env variables, so the
 * provider and models can change without code changes and no key is ever
 * committed. Any OpenAI-compatible endpoint works.
 */
const rawDim = process.env.AI_EMBEDDING_DIM?.trim();
const rawPriceIn = process.env.AI_PRICE_INPUT_PER_1M?.trim();
const rawPriceOut = process.env.AI_PRICE_OUTPUT_PER_1M?.trim();

export const aiConfig = {
  baseUrl: process.env.AI_BASE_URL?.trim() || "",
  apiKey: process.env.AI_API_KEY?.trim() || "",
  chatModel: process.env.AI_CHAT_MODEL?.trim() || "deepseek-v4.1-flash",
  /** Model that reads images (NO PHOTO sticker check, #89). gpt-oss-120b cannot see images. */
  visionModel: process.env.AI_VISION_MODEL?.trim() || "glm-5.3-flash",
  embeddingModel: process.env.AI_EMBEDDING_MODEL?.trim() || "bge-m3",
  /** Must match the embedding model (bge-m3 = 1024). Changing it needs a fresh ai_chunks table. */
  embeddingDim: rawDim ? Number(rawDim) : 1024,
  databaseUrl: process.env.DATABASE_URL?.trim() || "",
  /** Optional prices in USD per 1M tokens, only for the cost estimate in the usage log. */
  priceInputPer1M: rawPriceIn ? Number(rawPriceIn) : 0,
  priceOutputPer1M: rawPriceOut ? Number(rawPriceOut) : 0,
};

/** The model is reachable (chat and embeddings). */
export function aiEnabled() {
  return Boolean(aiConfig.baseUrl && aiConfig.apiKey);
}

/** Slide search needs both the model and Postgres with pgvector. */
export function ragEnabled() {
  return aiEnabled() && Boolean(aiConfig.databaseUrl);
}

let provider: ReturnType<typeof createOpenAICompatible> | undefined;

function getProvider() {
  provider ??= createOpenAICompatible({
    name: "ai",
    baseURL: aiConfig.baseUrl,
    apiKey: aiConfig.apiKey,
    // JSON-schema structured output (response_format) for generateStructured; without it the
    // provider ignores the schema (tested 2026-11-28 with deepseek-v4.1-flash and gpt-oss-120b).
    supportsStructuredOutputs: true,
    // Token usage in every response, for usage/cost logging (usage.ts).
    includeUsage: true,
  });
  return provider;
}

export const chatModel = () => getProvider().chatModel(aiConfig.chatModel);
export const visionModel = () => getProvider().chatModel(aiConfig.visionModel);
export const embeddingModel = () => getProvider().embeddingModel(aiConfig.embeddingModel);
