import assert from "node:assert/strict";
import test from "node:test";
// Node 22 strips the types of this dependency-free module, so the real source is under test.
import { bannerAnnouncement } from "../src/lib/announcement-banner.ts";

const seed = { id: "an-1", level: "info", createdAt: "2027-05-12T07:45:00+02:00", pinned: false };
const pinnedInfo = { id: "pin", level: "info", createdAt: "2027-05-12T07:00:00.000Z", pinned: true }; // 09:00 CEST
const important = { id: "imp", level: "warning", createdAt: "2027-05-12T08:40:00.000Z", pinned: false }; // 10:40 CEST

test("a newer Important shows even when an Info post is pinned (feed is pinned-first)", () => {
  assert.equal(bannerAnnouncement([pinnedInfo, important, seed])?.id, "imp");
});

test("no banner when the newest post is Info and nothing Important is pinned", () => {
  const laterInfo = { id: "later", level: "info", createdAt: "2027-05-12T09:00:00.000Z", pinned: false };
  assert.equal(bannerAnnouncement([important, laterInfo, seed]), undefined);
  assert.equal(bannerAnnouncement([]), undefined);
});

test("a pinned Important stays in the banner after a newer Info", () => {
  const pinnedImportant = { ...important, id: "pin-imp", pinned: true };
  const laterInfo = { id: "later", level: "info", createdAt: "2027-05-12T09:00:00.000Z", pinned: false };
  assert.equal(bannerAnnouncement([pinnedImportant, laterInfo, seed])?.id, "pin-imp");
});

test("times compare as instants, not strings (+02:00 vs Z), and a scheduled post counts from publishAt", () => {
  // 09:30+02:00 is 07:30Z, older than 08:00Z although the string sorts first.
  const olderImportant = { id: "old-imp", level: "warning", createdAt: "2027-05-12T09:30:00+02:00" };
  const newerInfo = { id: "new-info", level: "info", createdAt: "2027-05-12T08:00:00.000Z" };
  assert.equal(bannerAnnouncement([olderImportant, newerInfo]), undefined);

  const scheduledImportant = { id: "sched", level: "warning", createdAt: "2027-05-12T06:00:00.000Z", publishAt: "2027-05-12T10:00:00.000Z" };
  assert.equal(bannerAnnouncement([newerInfo, scheduledImportant])?.id, "sched");
});
