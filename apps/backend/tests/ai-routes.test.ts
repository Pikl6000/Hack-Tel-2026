import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { AiTestResponse, AiUsageResponse } from "@hacktel/shared";
import { authenticatedCookie } from "./helpers/auth";

/**
 * Organizer AI endpoints (#21) against a fake OpenAI-compatible provider:
 * organizer-only access, validated structured output, clear 503s for invalid
 * output, missing key and timeouts, and the usage log.
 */
let tempDir = "";
let server: http.Server;
let app: typeof import("../src/app").app;
let aiConfig: typeof import("../src/ai/config").aiConfig;
let toHttpError: typeof import("../src/ai/structured").toHttpError;
let reply: unknown = {};
let lastBody: { response_format?: { type: string } } = {};

const idea = { title: "Zero trust without the buzzwords", abstract: "What three rollouts taught us.", tags: ["security"], durationMinutes: 30 };

const post = (cookie: string | undefined, body: unknown = {}) =>
  app.request("http://test/api/ai/test", {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });

describe("organizer AI endpoints", () => {
  before(async () => {
    server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        lastBody = JSON.parse(raw);
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify({
            id: "x",
            object: "chat.completion",
            created: 0,
            model: "fake",
            choices: [{ index: 0, message: { role: "assistant", content: typeof reply === "string" ? reply : JSON.stringify(reply) }, finish_reason: "stop" }],
            usage: { prompt_tokens: 12, completion_tokens: 34, total_tokens: 46 },
          }),
        );
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-ai-test-"));
    process.env.DATA_DIR = tempDir;
    process.env.AI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
    process.env.AI_API_KEY = "test-key";
    process.env.AI_PRICE_INPUT_PER_1M = "1";
    process.env.AI_PRICE_OUTPUT_PER_1M = "2";
    delete process.env.DATABASE_URL;
    app = (await import("../src/app")).app;
    aiConfig = (await import("../src/ai/config")).aiConfig;
    toHttpError = (await import("../src/ai/structured")).toHttpError;
  });

  after(() => {
    server?.close();
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("is for organizers only", async () => {
    assert.equal((await post(undefined)).status, 401);
    assert.equal((await post(await authenticatedCookie("jana@techforward.example"))).status, 403);
    const usage = await app.request("http://test/api/ai/usage", { headers: { cookie: await authenticatedCookie("jana@techforward.example") } });
    assert.equal(usage.status, 403);
  });

  it("returns JSON validated by the shared schema, using JSON-schema structured output", async () => {
    reply = idea;
    const res = await post(await authenticatedCookie("petra@techforward.example"), { topic: "zero trust" });
    assert.equal(res.status, 200);
    const body = (await res.json()) as AiTestResponse;
    assert.deepEqual(body.result, idea);
    assert.deepEqual(body.usage, { inputTokens: 12, outputTokens: 34, costUsd: (12 * 1 + 34 * 2) / 1_000_000 });
    assert.equal(lastBody.response_format?.type, "json_schema");
  });

  it("turns output that breaks the schema into a clear 503", async () => {
    const cookie = await authenticatedCookie("petra@techforward.example");
    reply = { ...idea, durationMinutes: 900 };
    let res = await post(cookie);
    assert.equal(res.status, 503);
    assert.match(((await res.json()) as { error: string }).error, /unexpected format/);
    reply = "not json at all";
    res = await post(cookie);
    assert.equal(res.status, 503);
  });

  it("maps timeouts to a clear message", () => {
    const timeout = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    const e = toHttpError(timeout, 30_000);
    assert.equal(e.status, 503);
    assert.match(e.message, /did not answer within 30 s/);
  });

  it("returns 503 without an API key", async () => {
    const key = aiConfig.apiKey;
    aiConfig.apiKey = "";
    try {
      const res = await post(await authenticatedCookie("petra@techforward.example"));
      assert.equal(res.status, 503);
    } finally {
      aiConfig.apiKey = key;
    }
  });

  it("logs token usage and cost per feature", async () => {
    const res = await app.request("http://test/api/ai/usage", { headers: { cookie: await authenticatedCookie("petra@techforward.example") } });
    assert.equal(res.status, 200);
    const body = (await res.json()) as AiUsageResponse;
    const test = body.features.find((f) => f.feature === "test");
    assert.ok(test && test.calls >= 3 && test.failed >= 2);
    assert.equal(body.pricesConfigured, true);
    assert.ok(body.total.inputTokens >= 12);
  });
});
