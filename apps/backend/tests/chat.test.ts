import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { ChatResponse } from "@hacktel/shared";
import { authenticatedCookie } from "./helpers/auth";

/**
 * POST /api/chat against a fake OpenAI-compatible provider: the "model" searches
 * the agenda, picks one real and one invented card, then answers. Checks the tool
 * loop, card hydration and that invented ids never reach the client.
 */
type Msg = { role: string; content?: string | null; tool_calls?: unknown[] };

let tempDir = "";
let server: http.Server;
let app: typeof import("../src/app").app;
let aiConfig: typeof import("../src/ai/config").aiConfig;
const requests: { messages: Msg[]; tools?: { function: { name: string } }[] }[] = [];

function completion(message: Record<string, unknown>, finish: string) {
  return {
    id: "cmpl-test",
    object: "chat.completion",
    created: 0,
    model: "fake",
    choices: [{ index: 0, message: { role: "assistant", content: null, ...message }, finish_reason: finish }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  };
}
const call = (name: string, args: unknown) => ({
  tool_calls: [{ id: `call-${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }],
});

function fakeModel(body: { messages: Msg[] }) {
  const tools = body.messages.filter((m) => m.role === "tool");
  if (tools.length === 0) return completion(call("find_sessions", { query: "zero trust" }), "tool_calls");
  if (tools.length === 1) {
    const found = JSON.parse(String(tools[0].content)) as { sessions: { id: string }[] };
    const cards = [
      { type: "session", id: found.sessions[0].id },
      { type: "session", id: "invented-id" },
    ];
    return completion(call("show_cards", { cards }), "tool_calls");
  }
  return completion({ content: "**Zero trust in practice** starts at 10:30 in Room Beta." }, "stop");
}

const post = (body: unknown, cookie?: string) =>
  app.request("http://test/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });

describe("AI chat route", () => {
  before(async () => {
    server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = JSON.parse(raw);
        requests.push(body);
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(fakeModel(body)));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-chat-test-"));
    process.env.DATA_DIR = tempDir;
    process.env.AI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
    process.env.AI_API_KEY = "test-key";
    delete process.env.DATABASE_URL;
    app = (await import("../src/app")).app;
    aiConfig = (await import("../src/ai/config")).aiConfig;
  });

  after(() => {
    server?.close();
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("requires a signed-in attendee and a valid body", async () => {
    assert.equal((await post({ message: "hi" })).status, 401);
    const cookie = await authenticatedCookie("jana@techforward.example");
    assert.equal((await post({ message: "   " }, cookie)).status, 422);
    assert.equal((await post({ message: "x".repeat(1001) }, cookie)).status, 422);
  });

  it("answers with text and only cards that exist in the event", async () => {
    const cookie = await authenticatedCookie("jana@techforward.example");
    const res = await post({ message: "When is the zero trust talk?", history: [{ role: "user", content: "hi" }] }, cookie);
    assert.equal(res.status, 200);
    const body = (await res.json()) as ChatResponse;
    assert.match(body.text, /Zero trust/);
    assert.equal(body.cards.length, 1);
    const card = body.cards[0];
    assert.equal(card.type, "session");
    if (card.type !== "session") return;
    assert.match(card.data.title, /Zero trust/i);
    assert.equal(card.data.href, `/e/tech-forward/sessions/${card.id}`);
    assert.ok(card.data.room?.name);

    // No event id is ever offered to the model, and slide search is off without a database.
    const names = requests[0].tools?.map((t) => t.function.name) ?? [];
    assert.ok(names.includes("find_sessions") && names.includes("show_cards"));
    assert.ok(!names.includes("search_content"));
    assert.equal(requests[0].messages.at(-1)?.content, "When is the zero trust talk?");
  });

  it("returns 503 when no AI key is configured", async () => {
    const cookie = await authenticatedCookie("jana@techforward.example");
    const key = aiConfig.apiKey;
    aiConfig.apiKey = "";
    try {
      assert.equal((await post({ message: "hi" }, cookie)).status, 503);
    } finally {
      aiConfig.apiKey = key;
    }
  });
});
