import { test } from "node:test";
import assert from "node:assert/strict";
import { EventChatInput, EventDraftSchema, checkDraft, diffDraft, emptyDraft, isDraftReady, type EventDraft } from "@hacktel/shared";

const t = (hhmm: string) => `2027-05-20T${hhmm}:00+02:00`;

const readyDraft = (): EventDraft =>
  EventDraftSchema.parse({
    event: {
      name: "AI Day",
      slug: "ai-day-2027",
      start: t("09:00"),
      end: t("17:00"),
      timezone: "Europe/Bratislava",
      venue: { name: "Bratislava Congress Hall" },
    },
    rooms: [
      { key: "hall", name: "Main hall", capacity: 150 },
      { key: "lab", name: "Lab", capacity: 30 },
    ],
    tracks: [{ key: "llm", name: "LLMs", color: "#2563eb" }],
    speakers: [{ key: "jana", name: "Jana Nováková" }],
    sessions: [
      { key: "open", title: "Opening keynote", type: "keynote", start: t("09:00"), end: t("09:45"), roomKey: "hall", speakerKeys: ["jana"], plenary: true },
      { key: "ws", title: "Prompting workshop", type: "workshop", start: t("10:00"), end: t("11:30"), roomKey: "lab", trackKey: "llm", speakerKeys: ["jana"], capacity: 25 },
      { key: "lunch", title: "Lunch", type: "break", start: t("12:00"), end: t("13:00"), roomKey: "hall" },
    ],
  });

const paths = (draft: EventDraft, severity?: string) =>
  checkDraft(draft)
    .filter((i) => !severity || i.severity === severity)
    .map((i) => i.path);

test("a complete draft without conflicts is ready", () => {
  const issues = checkDraft(readyDraft());
  assert.deepEqual(issues, []);
  assert.equal(isDraftReady(issues), true);
});

test("an empty draft lists what is missing and is not ready", () => {
  const issues = checkDraft(emptyDraft());
  assert.ok(issues.every((i) => i.severity === "missing"));
  assert.deepEqual(
    issues.map((i) => i.path),
    ["event.name", "event.slug", "event.start", "event.end", "event.timezone", "event.venue", "rooms", "sessions"],
  );
  assert.equal(isDraftReady(issues), false);
});

test("two sessions in one room at the same time are reported once", () => {
  const draft = readyDraft();
  draft.sessions.push({ ...draft.sessions[1], key: "ws2", title: "Second workshop", start: t("11:00"), end: t("12:00") });
  const errors = checkDraft(draft).filter((i) => i.severity === "error");
  assert.equal(errors.length, 1);
  assert.equal(errors[0].path, "sessions.ws2.roomKey");
  assert.match(errors[0].message, /Lab is already booked: “Prompting workshop”/);
});

test("session capacity above the room is an error", () => {
  const draft = readyDraft();
  draft.sessions[1].capacity = 40;
  assert.deepEqual(paths(draft, "error"), ["sessions.ws.capacity"]);
});

test("unknown room, track and speaker keys are errors", () => {
  const draft = readyDraft();
  Object.assign(draft.sessions[1], { roomKey: "nowhere", trackKey: "x", speakerKeys: ["ghost"] });
  assert.deepEqual(paths(draft, "error"), ["sessions.ws.roomKey", "sessions.ws.trackKey", "sessions.ws.speakerKeys"]);
});

test("session outside the event time is an error", () => {
  const draft = readyDraft();
  Object.assign(draft.sessions[2], { start: t("17:00"), end: t("18:00") });
  assert.deepEqual(paths(draft, "error"), ["sessions.lunch.start"]);
});

test("event that ends before it starts is an error", () => {
  const draft = readyDraft();
  draft.event.end = t("08:00");
  assert.ok(paths(draft, "error").includes("event.end"));
});

test("talk without a speaker is only a warning, a break is fine", () => {
  const draft = readyDraft();
  draft.sessions[0].speakerKeys = [];
  const issues = checkDraft(draft);
  assert.deepEqual(issues.map((i) => [i.severity, i.path]), [["warning", "sessions.open.speakerKeys"]]);
  assert.equal(isDraftReady(issues), true);
});

test("duplicate keys are errors", () => {
  const draft = readyDraft();
  draft.rooms.push({ ...draft.rooms[1] });
  assert.ok(paths(draft, "error").includes("rooms.lab"));
});

test("without event times only conflicts are checked, no outside_event", () => {
  const draft = readyDraft();
  delete draft.event.start;
  delete draft.event.end;
  assert.deepEqual(paths(draft, "error"), []);
  assert.deepEqual(paths(draft, "missing"), ["event.start", "event.end"]);
});

test("chat input accepts a pasted agenda up to 2000 chars", () => {
  assert.equal(EventChatInput.safeParse({ message: "x".repeat(2000) }).success, true);
  assert.equal(EventChatInput.safeParse({ message: "x".repeat(2001) }).success, false);
  assert.equal(EventChatInput.safeParse({ message: "  " }).success, false);
  assert.equal(EventChatInput.safeParse({ sessionId: "nope", message: "hi" }).success, false);
});

test("capacity may not drop below seats already taken (editing)", () => {
  const draft = readyDraft();
  draft.sessions[1].capacity = 10;
  assert.deepEqual(paths(draft, "error"), []);
  const issues = checkDraft(draft, { booked: { ws: 20 } });
  assert.deepEqual(issues.filter((i) => i.severity === "error").map((i) => i.path), ["sessions.ws.capacity"]);
});

test("diffDraft lists new, changed and removed items, ignoring key order", () => {
  const base = readyDraft();
  const draft = structuredClone(base);
  assert.deepEqual(diffDraft(base, draft), []);
  // Same values in another key order are not a change.
  draft.rooms[0] = { capacity: 150, name: "Main hall", key: "hall" } as EventDraft["rooms"][number];
  assert.deepEqual(diffDraft(base, draft), []);

  draft.event.name = "AI Day 2027";
  draft.sessions[0].title = "Welcome";
  draft.sessions.splice(2, 1);
  draft.tracks.push({ key: "cloud", name: "Cloud", color: "#16a34a" });
  assert.deepEqual(diffDraft(base, draft), [
    { kind: "changed", section: "event", label: "name" },
    { kind: "new", section: "tracks", key: "cloud", label: "Cloud" },
    { kind: "changed", section: "sessions", key: "open", label: "Welcome" },
    { kind: "removed", section: "sessions", key: "lunch", label: "Lunch" },
  ]);
});
