import { test } from "node:test";
import assert from "node:assert/strict";
import { SessionInput, checkSchedule, toEventZoneIso, type ScheduleContext } from "@hacktel/shared";

const t = (hhmm: string) => `2027-05-12T${hhmm}:00+02:00`;
const ctx: ScheduleContext = {
  event: { start: t("08:00"), end: t("19:00"), timezone: "Europe/Bratislava" },
  rooms: [
    { id: "r-a", name: "Room A", capacity: 70 },
    { id: "r-b", name: "Room B", capacity: 30 },
  ],
  sessions: [{ id: "s-1", title: "Existing", start: t("10:30"), end: t("11:15"), roomId: "r-a" }],
};
const codes = (draft: Parameters<typeof checkSchedule>[0]) => checkSchedule(draft, ctx).map((i) => i.code);

test("overlapping session in the same room is a conflict", () => {
  const issues = checkSchedule({ start: t("11:00"), end: t("11:45"), roomId: "r-a" }, ctx);
  assert.deepEqual(issues.map((i) => i.code), ["room_conflict"]);
  assert.deepEqual(issues[0].path, ["roomId"]);
  assert.equal(issues[0].conflicts?.[0].id, "s-1");
  assert.match(issues[0].message, /Room A is already booked: “Existing” 10:30–11:15/);
});

test("back-to-back sessions and other rooms are fine", () => {
  assert.deepEqual(codes({ start: t("11:15"), end: t("12:00"), roomId: "r-a" }), []);
  assert.deepEqual(codes({ start: t("09:45"), end: t("10:30"), roomId: "r-a" }), []);
  assert.deepEqual(codes({ start: t("10:30"), end: t("11:15"), roomId: "r-b" }), []);
});

test("a session does not collide with itself when edited", () => {
  assert.deepEqual(codes({ id: "s-1", start: t("10:45"), end: t("11:30"), roomId: "r-a" }), []);
});

test("offsets are compared as instants", () => {
  // 09:00Z = 11:00 CEST, inside the existing 10:30–11:15 session.
  assert.deepEqual(codes({ start: "2027-05-12T09:00:00Z", end: "2027-05-12T09:30:00Z", roomId: "r-a" }), ["room_conflict"]);
});

test("session seats cannot exceed the room", () => {
  assert.deepEqual(codes({ start: t("13:00"), end: t("14:00"), roomId: "r-b", capacity: 31 }), ["over_capacity"]);
  assert.deepEqual(codes({ start: t("13:00"), end: t("14:00"), roomId: "r-b", capacity: 30 }), []);
});

test("session must fit within the event", () => {
  assert.deepEqual(codes({ start: t("18:30"), end: t("19:30"), roomId: "r-b" }), ["outside_event"]);
  assert.deepEqual(codes({ start: t("07:30"), end: t("08:30"), roomId: "r-b" }), ["outside_event"]);
});

test("SessionInput rejects end before start and clears empty optional fields", () => {
  const base = { title: "T", type: "talk", start: t("10:00"), end: t("11:00"), roomId: "r-a" };
  assert.equal(SessionInput.safeParse({ ...base, end: t("09:00") }).success, false);
  const ok = SessionInput.parse({ ...base, trackId: "", slidesUrl: "", capacity: null });
  assert.equal(ok.trackId, undefined);
  assert.equal(ok.slidesUrl, undefined);
  assert.equal(ok.capacity, undefined);
  assert.equal(SessionInput.safeParse({ ...base, slidesUrl: "javascript:alert(1)" }).success, false);
  assert.equal(SessionInput.safeParse({ ...base, slidesUrl: "//evil.example/x.pdf" }).success, false);
  assert.equal(SessionInput.parse({ ...base, slidesUrl: "/slides/talk.pdf" }).slidesUrl, "/slides/talk.pdf");
});

test("effective seats may not drop below people already booked", () => {
  // Own limit, inherited room limit, and plenary sessions (no seats) are all handled.
  assert.deepEqual(codes({ id: "s-1", start: t("10:30"), end: t("11:15"), roomId: "r-a", capacity: 20, booked: 25 }), ["below_booked"]);
  assert.deepEqual(codes({ id: "s-1", start: t("10:30"), end: t("11:15"), roomId: "r-b", booked: 31 }), ["below_booked"]);
  assert.deepEqual(codes({ id: "s-1", start: t("10:30"), end: t("11:15"), roomId: "r-b", booked: 31, plenary: true }), []);
  assert.deepEqual(codes({ id: "s-1", start: t("10:30"), end: t("11:15"), roomId: "r-a", capacity: 25, booked: 25 }), []);
});

test("toEventZoneIso rewrites any offset to the event zone, same instant", () => {
  assert.equal(toEventZoneIso("2027-05-12T08:30:00Z", "Europe/Bratislava"), "2027-05-12T10:30:00+02:00");
  assert.equal(toEventZoneIso("2027-01-12T08:30:00Z", "Europe/Bratislava"), "2027-01-12T09:30:00+01:00");
  assert.equal(toEventZoneIso(t("09:00"), "Europe/Bratislava"), t("09:00"));
});
