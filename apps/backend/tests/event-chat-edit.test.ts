import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { EventEditChatResponse, SessionWithStats } from "@hacktel/shared";
import { adminCookie, authenticatedCookie } from "./helpers/auth";

/**
 * Editing a saved event through the chat: POST /api/events/:slug/ai/event-chat
 * (+ apply) against a fake OpenAI-compatible provider, on the TECH FORWARD seed.
 * The "model" changes the tagline, renames one session, adds a room with a new
 * session, removes a session without registrations and tries to remove one
 * with registrations (refused). Nothing is saved before "apply".
 */
type Msg = { role: string; content?: string | null };

let tempDir = "";
let server: http.Server;
let app: typeof import("../src/app").app;
let data: typeof import("../src/data").data;
const toolResults: string[] = [];
let plan: [string, unknown][] = [];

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

function fakeModel(body: { messages: Msg[] }) {
  const tools = body.messages.filter((m) => m.role === "tool");
  if (tools.length === 0 && plan.length) {
    return completion(
      { tool_calls: plan.map(([name, args], i) => ({ id: `call-${i}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) },
      "tool_calls",
    );
  }
  for (const m of tools) toolResults.push(String(m.content));
  return completion({ content: "Done. Check the preview and press Apply changes." }, "stop");
}

const post = (url: string, body: unknown, cookie?: string) =>
  app.request(`http://test/api/events/tech-forward/ai/event-chat${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });

const seats = (s: SessionWithStats) => s.stats.going + s.stats.waitlist;

describe("event edit chat", () => {
  let eventId = "";
  let booked: SessionWithStats;
  let free: SessionWithStats;
  let renamed: SessionWithStats;

  before(async () => {
    server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(fakeModel(JSON.parse(raw))));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-event-edit-test-"));
    process.env.DATA_DIR = tempDir;
    process.env.GEOCODER_URL = "off";
    process.env.AI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
    process.env.AI_API_KEY = "test-key";
    delete process.env.DATABASE_URL;
    app = (await import("../src/app")).app;
    data = (await import("../src/data")).data;

    const event = (await data.getEvent("tech-forward"))!;
    eventId = event.id;
    const sessions = await data.listSessions(event.id);
    booked = sessions.find((s) => seats(s) > 0)!;
    const unbooked = sessions.filter((s) => seats(s) === 0 && s.id !== booked.id);
    free = unbooked[0];
    renamed = unbooked.find((s) => s.slidesUrl) ?? unbooked[1];
    assert.ok(booked && free && renamed && free.id !== renamed.id, "seed has booked and free sessions");

    plan = [
      ["set_event_fields", { tagline: "Edited by chat", slug: "other-slug" }], // slug change refused
      ["set_event_fields", { tagline: "Edited by chat" }],
      ["upsert_session", { key: renamed.id, title: "Renamed by chat", type: renamed.type, start: renamed.start, end: renamed.end, roomKey: renamed.roomId, trackKey: renamed.trackId, speakerKeys: renamed.speakerIds, description: renamed.description, capacity: renamed.capacity, plenary: renamed.plenary, language: renamed.language }],
      ["upsert_room", { key: "pop-up", name: "Pop-up room", capacity: 20 }],
      ["upsert_session", { key: "new-meetup", title: "Chat meetup", type: "networking", start: event.start, end: new Date(Date.parse(event.start) + 30 * 60_000).toISOString(), roomKey: "pop-up" }],
      ["remove_session", { key: free.id }],
      ["remove_session", { key: booked.id }], // refused: people registered
    ];
  });

  after(() => {
    server?.close();
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("is for admins and organizers of the event only", async () => {
    assert.equal((await post("", { message: "hi" })).status, 401);
    const attendee = await authenticatedCookie("jana@techforward.example");
    assert.equal((await post("", { message: "hi" }, attendee)).status, 403);
    const res = await app.request("http://test/api/events/nope/ai/event-chat", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: await adminCookie() },
      body: JSON.stringify({ message: "hi" }),
    });
    assert.equal(res.status, 404);
  });

  it("shows the changes, refuses to remove booked sessions and saves nothing", async () => {
    const organizer = await authenticatedCookie("petra@techforward.example");
    const res = await post("", { message: "Change the tagline, rename a talk, add a meetup" }, organizer);
    assert.equal(res.status, 200);
    const body = (await res.json()) as EventEditChatResponse;

    assert.ok(toolResults.some((r) => /slug/.test(r) && /cannot change/.test(r)));
    assert.ok(toolResults.some((r) => /registered/.test(r)));
    const kinds = body.changes.map((ch) => `${ch.section}:${ch.kind}:${ch.key ?? ""}`).sort();
    assert.deepEqual(
      kinds,
      ["event:changed:", `rooms:new:pop-up`, `sessions:changed:${renamed.id}`, `sessions:new:new-meetup`, `sessions:removed:${free.id}`].sort(),
    );
    assert.equal(body.changes.find((ch) => ch.section === "event")!.label, "tagline");
    assert.ok(body.draft.sessions.some((s) => s.key === booked.id));
    assert.ok(body.issues.some((i) => i.severity === "warning" && /cannot be deleted/.test(i.message)));
    assert.equal(body.ready, true);

    // Nothing saved yet.
    assert.notEqual((await data.getEvent("tech-forward"))!.tagline, "Edited by chat");
    assert.ok(await data.getSession(free.id));

    // An organizer cannot continue an admin's conversation and vice versa: it just starts fresh.
    const admin = await adminCookie();
    const fresh = (await (await post("", { sessionId: body.sessionId, message: "x" }, admin)).json()) as EventEditChatResponse;
    assert.notEqual(fresh.sessionId, body.sessionId);

    const applied = await post(`/${body.sessionId}/apply`, {}, organizer);
    assert.equal(applied.status, 200);
    assert.deepEqual(await applied.json(), { slug: "tech-forward", applied: 5 });

    assert.equal((await data.getEvent("tech-forward"))!.tagline, "Edited by chat");
    const after = await data.listSessions(eventId);
    const r = after.find((s) => s.id === renamed.id)!;
    assert.equal(r.title, "Renamed by chat");
    assert.equal(r.slidesUrl, renamed.slidesUrl, "links the chat does not edit are kept");
    assert.ok(!after.some((s) => s.id === free.id));
    assert.ok(after.some((s) => s.id === booked.id));
    const meetup = after.find((s) => s.title === "Chat meetup")!;
    const room = (await data.listRooms(eventId)).find((x) => x.id === meetup.roomId)!;
    assert.equal(room.name, "Pop-up room");

    // The conversation is closed after apply.
    assert.equal((await post(`/${body.sessionId}/apply`, {}, organizer)).status, 404);
  });

  it("refuses to apply when nothing changed", async () => {
    const saved = plan;
    plan = [];
    try {
      const admin = await adminCookie();
      const body = (await (await post("", { message: "hi" }, admin)).json()) as EventEditChatResponse;
      assert.deepEqual(body.changes, []);
      assert.equal((await post(`/${body.sessionId}/apply`, {}, admin)).status, 422);
    } finally {
      plan = saved;
    }
  });

  it("does not double-count checked-in attendees and allows clearing capacity", async () => {
    const savedPlan = plan;
    const admin = await adminCookie();
    const room = await data.createRoom({ eventId, name: "Full check-in room", capacity: 10 });
    const event = (await data.getEvent("tech-forward"))!;
    const start = event.start;
    const end = new Date(Date.parse(event.start) + 45 * 60_000).toISOString();
    const full = await data.createSession({
      eventId,
      title: "Full talk",
      description: "",
      type: "talk",
      start,
      end,
      roomId: room.id,
      speakerIds: [],
      language: "EN",
      plenary: false,
      capacity: 1,
    });
    const attendee = (await data.getAttendeeByEmail(eventId, "jana@techforward.example"))!;
    await data.register(attendee.id, full.id);
    await data.checkIn(attendee.id, full.id);

    plan = [
      [
        "upsert_session",
        {
          key: full.id,
          title: "Full talk (uncapped)",
          type: full.type,
          start: full.start,
          end: full.end,
          roomKey: full.roomId,
          speakerKeys: [],
          description: "",
          plenary: false,
          language: "EN",
        },
      ],
    ];
    try {
      const chatRes = await post("", { message: "Remove capacity override" }, admin);
      assert.equal(chatRes.status, 200);
      const body = (await chatRes.json()) as EventEditChatResponse;
      assert.equal(body.ready, true, `checked-in attendee should not exceed capacity 1: ${JSON.stringify(body.issues)}`);

      const applied = await post(`/${body.sessionId}/apply`, {}, admin);
      assert.equal(applied.status, 200);
      const updated = (await data.getSession(full.id))!;
      assert.equal(updated.title, "Full talk (uncapped)");
      assert.equal(updated.capacity, undefined, "clearing capacity should remove the saved override");
    } finally {
      plan = savedPlan;
    }
  });

  it("handles cyclic session swaps when the store rejects temporary room overlaps", async () => {
    const savedPlan = plan;
    const admin = await adminCookie();
    const { HttpError } = await import("../src/lib/http");
    const room = await data.createRoom({ eventId, name: "Swap room", capacity: 20 });
    const event = (await data.getEvent("tech-forward"))!;
    const t0 = Date.parse(event.start);
    const slot1 = { start: new Date(t0).toISOString(), end: new Date(t0 + 30 * 60_000).toISOString() };
    const slot2 = { start: new Date(t0 + 30 * 60_000).toISOString(), end: new Date(t0 + 60 * 60_000).toISOString() };
    const a = await data.createSession({ eventId, title: "Talk A", description: "", type: "talk", ...slot1, roomId: room.id, speakerIds: [], language: "EN", plenary: false });
    const b = await data.createSession({ eventId, title: "Talk B", description: "", type: "talk", ...slot2, roomId: room.id, speakerIds: [], language: "EN", plenary: false });

    // Simulate PostgreSQL's sessions_no_room_overlap exclusion constraint on updateSession.
    const origUpdate = data.updateSession.bind(data);
    data.updateSession = async (sessionId, input) => {
      const others = (await data.listSessions(eventId)).filter((s) => s.id !== sessionId && s.roomId === input.roomId);
      const sStart = Date.parse(input.start);
      const sEnd = Date.parse(input.end);
      if (others.some((o) => Date.parse(o.start) < sEnd && sStart < Date.parse(o.end))) {
        throw new HttpError(409, "Room is already booked during this time");
      }
      return origUpdate(sessionId, input);
    };

    plan = [
      ["upsert_session", { key: a.id, title: a.title, type: a.type, ...slot2, roomKey: room.id, speakerKeys: [], description: "", plenary: false, language: "EN" }],
      ["upsert_session", { key: b.id, title: b.title, type: b.type, ...slot1, roomKey: room.id, speakerKeys: [], description: "", plenary: false, language: "EN" }],
    ];
    try {
      const chatRes = await post("", { message: "Swap Talk A and Talk B" }, admin);
      assert.equal(chatRes.status, 200);
      const body = (await chatRes.json()) as EventEditChatResponse;
      assert.equal(body.ready, true);

      const applied = await post(`/${body.sessionId}/apply`, {}, admin);
      assert.equal(applied.status, 200);
      const afterA = (await data.getSession(a.id))!;
      const afterB = (await data.getSession(b.id))!;
      assert.equal(Date.parse(afterA.start), Date.parse(slot2.start));
      assert.equal(Date.parse(afterB.start), Date.parse(slot1.start));
    } finally {
      data.updateSession = origUpdate;
      plan = savedPlan;
    }
  });
});
