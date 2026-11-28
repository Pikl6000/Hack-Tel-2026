import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { EventChatResponse } from "@hacktel/shared";
import { adminCookie, authenticatedCookie } from "./helpers/auth";

/**
 * POST /api/admin/ai/event-chat (+ commit) against a fake OpenAI-compatible
 * provider. The "model" fills the draft with tool calls (one of them invalid,
 * which must come back to it as an error), then answers. Nothing is stored
 * before the commit; the commit creates a draft event with its programme.
 */
type Msg = { role: string; content?: string | null };

let tempDir = "";
let server: http.Server;
let app: typeof import("../src/app").app;
let aiConfig: typeof import("../src/ai/config").aiConfig;
let data: typeof import("../src/data").data;
let mode: "full" | "partial" | "fail" = "full";
const toolResults: string[] = [];

const t = (hhmm: string) => `2027-05-20T${hhmm}:00+02:00`;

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
const calls = (...list: [string, unknown][]) => ({
  tool_calls: list.map(([name, args], i) => ({ id: `call-${i}-${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } })),
});

function fakeModel(body: { messages: Msg[] }) {
  const tools = body.messages.filter((m) => m.role === "tool");
  if (tools.length === 0) {
    const event = mode === "partial" ? { name: "AI Day" } : {
      name: "AI Day",
      slug: "ai-day-2027",
      start: t("09:00"),
      end: t("17:00"),
      timezone: "Europe/Bratislava",
      venueName: "Bratislava Congress Hall",
      venueAddress: "Main street 1, Bratislava",
    };
    return completion(
      calls(
        ["set_event_fields", event],
        ["upsert_room", { key: "hall", name: "Main hall", capacity: 150 }],
        ["upsert_room", { key: "lab", name: "Lab", capacity: 0 }], // invalid: capacity must be positive
        ["upsert_track", { key: "llm", name: "LLMs" }],
        ["upsert_speaker", { key: "jana", name: "Jana Nováková", company: "Telekom" }],
        ["upsert_session", { key: "open", title: "Opening keynote", type: "keynote", start: t("09:00"), end: t("09:45"), roomKey: "hall", speakerKeys: ["jana"], plenary: true }],
        ["upsert_session", { key: "talk", title: "LLMs in practice", type: "talk", start: t("10:00"), end: t("10:45"), roomKey: "hall", trackKey: "llm" }],
      ),
      "tool_calls",
    );
  }
  for (const m of tools) toolResults.push(String(m.content));
  if (mode === "fail") return null;
  return completion({ content: "I added the event, a room and two sessions. Who speaks in “LLMs in practice”?" }, "stop");
}

const post = (url: string, body: unknown, cookie?: string) =>
  app.request(`http://test/api/admin/ai/event-chat${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });

describe("event builder chat", () => {
  before(async () => {
    server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const out = fakeModel(JSON.parse(raw));
        if (!out) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: { message: "boom" } }));
          return;
        }
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(out));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-event-chat-test-"));
    process.env.DATA_DIR = tempDir;
    process.env.GEOCODER_URL = "off";
    process.env.AI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
    process.env.AI_API_KEY = "test-key";
    delete process.env.DATABASE_URL;
    app = (await import("../src/app")).app;
    aiConfig = (await import("../src/ai/config")).aiConfig;
    data = (await import("../src/data")).data;
  });

  after(() => {
    server?.close();
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("is for platform admins only and validates the body", async () => {
    assert.equal((await post("", { message: "hi" })).status, 401);
    // An organizer is not a platform admin.
    const organizer = await authenticatedCookie("petra@techforward.example");
    assert.equal((await post("", { message: "hi" }, organizer)).status, 401);
    const cookie = await adminCookie();
    assert.equal((await post("", { message: "  " }, cookie)).status, 422);
    assert.equal((await post("", { message: "x".repeat(2001) }, cookie)).status, 422);
    assert.equal((await post("/00000000-0000-4000-8000-000000000000/commit", {}, cookie)).status, 404);
  });

  it("builds a draft from tool calls, rejects invalid input and stores nothing", async () => {
    mode = "full";
    const cookie = await adminCookie();
    const eventsBefore = (await data.listEvents()).length;
    const res = await post("", { message: "One-day AI conference in Bratislava on 20 May 2027 for 150 people" }, cookie);
    assert.equal(res.status, 200);
    const body = (await res.json()) as EventChatResponse;
    assert.match(body.sessionId, /^[0-9a-f-]{36}$/);
    assert.match(body.text, /Who speaks/);
    assert.equal(body.draft.event.name, "AI Day");
    assert.deepEqual(body.draft.rooms.map((r) => r.key), ["hall"]);
    assert.equal(body.draft.tracks[0].color, "#2563eb");
    assert.equal(body.draft.sessions.length, 2);
    assert.ok(toolResults.some((r) => /capacity/.test(r) && /error/.test(r)));
    // The talk has no speaker: only a warning, the draft is ready.
    assert.deepEqual(body.issues.map((i) => [i.severity, i.path]), [["warning", "sessions.talk.speakerKeys"]]);
    assert.equal(body.ready, true);
    assert.equal((await data.listEvents()).length, eventsBefore);
  });

  it("commits a ready draft as a draft event with its programme", async () => {
    mode = "full";
    const cookie = await adminCookie();
    const { sessionId } = (await (await post("", { message: "Create it" }, cookie)).json()) as EventChatResponse;
    const res = await post(`/${sessionId}/commit`, {}, cookie);
    assert.equal(res.status, 201);
    assert.deepEqual(await res.json(), { slug: "ai-day-2027" });

    const event = (await data.getEvent("ai-day-2027"))!;
    assert.equal(event.status, "draft");
    assert.equal(event.brandColor, "#e20074");
    const [rooms, sessions, speakers] = await Promise.all([data.listRooms(event.id), data.listSessions(event.id), data.listSpeakers(event.id)]);
    assert.deepEqual(rooms.map((r) => r.name), ["Main hall"]);
    assert.equal(speakers[0].name, "Jana Nováková");
    const keynote = sessions.find((s) => s.title === "Opening keynote")!;
    assert.equal(keynote.roomId, rooms[0].id);
    assert.deepEqual(keynote.speakerIds, [speakers[0].id]);
    assert.ok(sessions.find((s) => s.title === "LLMs in practice")!.trackId);

    // The conversation is closed, and the same slug cannot be created twice.
    assert.equal((await post(`/${sessionId}/commit`, {}, cookie)).status, 404);
    const again = (await (await post("", { message: "Create it" }, cookie)).json()) as EventChatResponse;
    assert.equal((await post(`/${again.sessionId}/commit`, {}, cookie)).status, 409);
  });

  it("refuses to commit an incomplete draft", async () => {
    mode = "partial";
    const cookie = await adminCookie();
    const body = (await (await post("", { message: "AI Day" }, cookie)).json()) as EventChatResponse;
    assert.equal(body.ready, false);
    assert.ok(body.issues.some((i) => i.severity === "missing" && i.path === "event.start"));
    assert.equal((await post(`/${body.sessionId}/commit`, {}, cookie)).status, 422);
  });

  it("keeps the draft unchanged when the AI call fails", async () => {
    mode = "partial";
    const cookie = await adminCookie();
    const first = (await (await post("", { message: "AI Day" }, cookie)).json()) as EventChatResponse;
    mode = "fail";
    const res = await post("", { sessionId: first.sessionId, message: "more" }, cookie);
    assert.equal(res.status, 503);
    mode = "partial";
    // The next answer starts from the draft before the failed one (same session).
    const next = (await (await post("", { sessionId: first.sessionId, message: "again" }, cookie)).json()) as EventChatResponse;
    assert.equal(next.sessionId, first.sessionId);
    assert.equal(next.draft.sessions.length, 2);
  });

  it("returns 503 when no AI key is configured", async () => {
    const cookie = await adminCookie();
    const key = aiConfig.apiKey;
    aiConfig.apiKey = "";
    try {
      assert.equal((await post("", { message: "hi" }, cookie)).status, 503);
    } finally {
      aiConfig.apiKey = key;
    }
  });
});
