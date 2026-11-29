import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planSessionWrites, type SlotWrite } from "../src/lib/session-write-order";

const at = (id: string, from: string, to: string, roomId = "r1"): SlotWrite => ({
  id,
  roomId,
  start: `2027-05-12T${from}:00+02:00`,
  end: `2027-05-12T${to}:00+02:00`,
});
const ids = (plan: SlotWrite[] | null) => plan?.map((w) => w.id) ?? null;

describe("planSessionWrites (apply order of the event edit chat)", () => {
  it("moves the blocking session first when everything shifts later", () => {
    const saved = [at("lunch", "12:00", "13:00"), at("talk", "13:00", "14:00")];
    const writes = [at("lunch", "12:30", "13:30"), at("talk", "13:30", "14:30")];
    assert.deepEqual(ids(planSessionWrites(saved, new Set(), writes)), ["talk", "lunch"]);
  });

  it("uses the slot of a removed session and ignores other rooms", () => {
    const saved = [at("a", "09:00", "10:00"), at("drinks", "10:00", "11:00"), at("b", "10:00", "11:00", "r2")];
    const writes = [at("a", "10:00", "11:00"), at("new", "09:00", "10:00")];
    assert.deepEqual(ids(planSessionWrites(saved, new Set(["drinks"]), writes)), ["a", "new"]);
  });

  it("refuses a swap of two slots before anything is written", () => {
    const saved = [at("a", "09:00", "09:30"), at("b", "10:00", "10:30"), at("c", "11:00", "11:30")];
    const writes = [at("a", "10:00", "10:30"), at("b", "09:00", "09:30")];
    assert.equal(planSessionWrites(saved, new Set(["c"]), writes), null);
  });

  it("compares instants, not text, and treats end = start as no overlap", () => {
    const saved = [at("a", "09:00", "10:00")];
    const writes = [{ id: "b", roomId: "r1", start: "2027-05-12T08:00:00Z", end: "2027-05-12T09:00:00Z" }];
    assert.deepEqual(ids(planSessionWrites(saved, new Set(), writes)), ["b"]);
  });
});
