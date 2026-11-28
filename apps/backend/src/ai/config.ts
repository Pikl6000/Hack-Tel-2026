import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

/**
 * AI assistant settings (#23). Everything comes from env variables, so the
 * provider and models can change without code changes and no key is ever
 * committed. Any OpenAI-compatible endpoint works.
 */
const rawDim = process.env.AI_EMBEDDING_DIM?.trim();

export const aiConfig = {
  baseUrl: process.env.AI_BASE_URL?.trim() || "",
  apiKey: process.env.AI_API_KEY?.trim() || "",
  chatModel: process.env.AI_CHAT_MODEL?.trim() || "deepseek-v4.1-flash",
  embeddingModel: process.env.AI_EMBEDDING_MODEL?.trim() || "bge-m3",
  /** Must match the embedding model (bge-m3 = 1024). Changing it needs a fresh ai_chunks table. */
  embeddingDim: rawDim ? Number(rawDim) : 1024,
  databaseUrl: process.env.DATABASE_URL?.trim() || "",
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
  });
  return provider;
}

export const chatModel = () => getProvider().chatModel(aiConfig.chatModel);
export const embeddingModel = () => getProvider().embeddingModel(aiConfig.embeddingModel);
