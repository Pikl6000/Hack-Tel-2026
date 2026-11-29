import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { EventConfig, Room, Session } from "@hacktel/shared";
import { buildIcs, icsResponse } from "../src/lib/ics";

/** Reverse RFC 5545 line folding (CRLF followed by a single space). */
function unfoldIcs(ics: string): string[] {
  return ics.replace(/\r\n /g, "").split("\r\n").filter(Boolean);
}

const sampleEvent: EventConfig = {
  id: "ev-test",
  slug: "tech-forward",
  name: "TECH FORWARD",
  tagline: "Beyond the agenda",
  description: "Test event",
  start: "2027-05-12T08:00:00+02:00",
  end: "2027-05-12T19:00:00+02:00",
  timezone: "Europe/Bratislava",
  venue: {
    name: "Danube Hall",
    address: "Nábrežie 1, 811 02 Bratislava, Slovakia",
  },
  info: [],
  brandColor: "#e20074",
  languages: ["EN", "SK"],
};

const sampleRooms: Room[] = [
  { id: "r-main", eventId: "ev-test", name: "Main Stage", capacity: 220 },
  { id: "r-lab", eventId: "ev-test", name: "Room Alpha; Wing B, Floor 1\\2", capacity: 40 },
];

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: "s-10",
    eventId: "ev-test",
    title: "From LLM prototype to production",
    description: "Evaluation, monitoring and cost control.",
    type: "talk",
    start: "2027-05-12T10:30:00+02:00",
    end: "2027-05-12T11:15:00+02:00",
    roomId: "r-main",
    speakerIds: [],
    language: "EN",
    plenary: false,
    ...overrides,
  };
}

describe("buildIcs & iCalendar feed", () => {
  let tempDir = "";
  let app: (typeof import("../src/app"))["app"];
  let data: (typeof import("../src/data"))["data"];

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-ics-test-"));
    process.env.DATA_DIR = tempDir;
    ({ app } = await import("../src/app"));
    ({ data } = await import("../src/data"));
  });

  after(() => {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("formats DTSTART, DTEND and DTSTAMP in UTC and emits UID, LOCATION, URL and VALARM", () => {
    const session = makeSession({
      id: "s-42",
      start: "2027-05-12T10:30:00+02:00", // 08:30 UTC
      end: "2027-05-12T11:15:00+02:00", // 09:15 UTC
      teamsJoinUrl: "https://teams.example.com/l/meetup-join/42",
    });

    const raw = buildIcs({
      calendarName: "TECH FORWARD · my agenda",
      event: sampleEvent,
      sessions: [session],
      rooms: sampleRooms,
      baseUrl: "https://events.example.com",
    });

    assert.ok(raw.endsWith("\r\n"), "ICS output must terminate with CRLF");
    const lines = unfoldIcs(raw);

    assert.equal(lines[0], "BEGIN:VCALENDAR");
    assert.equal(lines[lines.length - 1], "END:VCALENDAR");
    assert.ok(lines.includes("VERSION:2.0"));
    assert.ok(lines.includes("METHOD:PUBLISH"));
    assert.ok(lines.includes("UID:s-42@tech-forward.beyond-agenda"));
    assert.ok(lines.includes("DTSTART:20270512T083000Z"));
    assert.ok(lines.includes("DTEND:20270512T091500Z"));

    const dtstamp = lines.find((l) => l.startsWith("DTSTAMP:"));
    assert.ok(dtstamp);
    assert.match(dtstamp, /^DTSTAMP:\d{8}T\d{6}Z$/);

    assert.ok(lines.includes("URL:https://events.example.com/e/tech-forward/sessions/s-42"));
    assert.ok(
      lines.includes("LOCATION:Main Stage\\, Danube Hall\\, Nábrežie 1\\, 811 02 Bratislava\\, Slovakia"),
    );

    const description = lines.find((l) => l.startsWith("DESCRIPTION:"));
    assert.ok(description);
    assert.match(description, /https:\/\/events\.example\.com\/e\/tech-forward\/sessions\/s-42/);
    assert.match(description, /Join online: https:\/\/teams\.example\.com\/l\/meetup-join\/42/);

    const alarmStart = lines.indexOf("BEGIN:VALARM");
    const alarmEnd = lines.indexOf("END:VALARM");
    assert.ok(alarmStart > 0 && alarmEnd > alarmStart, "VALARM block must be present");
    assert.ok(lines.slice(alarmStart, alarmEnd).includes("TRIGGER:-PT10M"));
  });

  it("escapes backslashes, semicolons, commas, and LF/CRLF newlines in text properties", () => {
    const session = makeSession({
      roomId: "r-lab",
      title: "Security; Trust, & Path\\Zero\nPart 1",
      description: "Line A\r\nLine B; comma, slash\\end\nLine C",
    });

    const lines = unfoldIcs(
      buildIcs({
        calendarName: "My; Calendar, Name\\2027\nLive",
        event: sampleEvent,
        sessions: [session],
        rooms: sampleRooms,
        baseUrl: "https://events.example.com",
      }),
    );

    assert.ok(lines.includes("X-WR-CALNAME:My\\; Calendar\\, Name\\\\2027\\nLive"));
    assert.ok(lines.includes("SUMMARY:Security\\; Trust\\, & Path\\\\Zero\\nPart 1 · TECH FORWARD"));
    assert.ok(
      lines.includes(
        "LOCATION:Room Alpha\\; Wing B\\, Floor 1\\\\2\\, Danube Hall\\, Nábrežie 1\\, 811 02 Bratislava\\, Slovakia",
      ),
    );

    const eventDesc = lines.find((l, idx) => l.startsWith("DESCRIPTION:") && lines[idx - 1]?.startsWith("LOCATION:"));
    assert.ok(eventDesc);
    assert.ok(
      eventDesc.startsWith(
        "DESCRIPTION:Line A\\nLine B\\; comma\\, slash\\\\end\\nLine C\\n\\nhttps://events.example.com/e/tech-forward/sessions/s-10",
      ),
    );
    assert.equal(eventDesc.includes("Join online:"), false, "Join online line omitted when teamsJoinUrl is absent");
  });

  it("folds lines at 75 UTF-8 octets without splitting multi-byte characters", () => {
    const multiByteTitle = "Príprava a škálovanie — žltučký kôň úpěl ďábelské ódy ".repeat(4).trim();
    const longDescription = "Čučoriedka & žriebä: ".repeat(12);

    const raw = buildIcs({
      calendarName: "Dlhočizný názov kalendára s diakritikou — ľščťžýáíéúäňô ".repeat(2),
      event: sampleEvent,
      sessions: [makeSession({ title: multiByteTitle, description: longDescription })],
      rooms: sampleRooms,
      baseUrl: "https://events.example.com",
    });

    const physicalLines = raw.split("\r\n");
    assert.equal(physicalLines[physicalLines.length - 1], "", "trailing CRLF produces empty final split segment");

    for (const line of physicalLines.slice(0, -1)) {
      const octets = Buffer.byteLength(line, "utf8");
      assert.ok(octets <= 75, `expected <= 75 octets, got ${octets} in line: ${line}`);
      assert.equal(line.includes("\uFFFD"), false, "folding must not corrupt multi-byte UTF-8 characters");
    }

    const unfolded = unfoldIcs(raw);
    assert.ok(unfolded.includes(`SUMMARY:${multiByteTitle} · TECH FORWARD`));
  });

  it("supports multiple sessions in one calendar, empty session lists, and missing room fallback", () => {
    const emptyLines = unfoldIcs(
      buildIcs({
        calendarName: "Empty",
        event: sampleEvent,
        sessions: [],
        rooms: sampleRooms,
        baseUrl: "https://events.example.com",
      }),
    );
    assert.equal(emptyLines.includes("BEGIN:VEVENT"), false);
    assert.equal(emptyLines[emptyLines.length - 1], "END:VCALENDAR");

    const multiLines = unfoldIcs(
      buildIcs({
        calendarName: "Multi",
        event: sampleEvent,
        sessions: [
          makeSession({ id: "s-a", start: "2027-05-12T09:00:00+02:00", end: "2027-05-12T09:30:00+02:00" }),
          makeSession({
            id: "s-b",
            roomId: "r-unknown",
            start: "2027-05-12T13:15:00+02:00",
            end: "2027-05-12T14:00:00+02:00",
          }),
        ],
        rooms: sampleRooms,
        baseUrl: "https://events.example.com",
      }),
    );

    const uids = multiLines.filter((l) => l.startsWith("UID:"));
    assert.deepEqual(uids, ["UID:s-a@tech-forward.beyond-agenda", "UID:s-b@tech-forward.beyond-agenda"]);
    assert.ok(multiLines.includes("LOCATION:\\, Danube Hall\\, Nábrežie 1\\, 811 02 Bratislava\\, Slovakia"));
  });

  it("icsResponse sets calendar Content-Type, inline filename, and no-store caching", async () => {
    const res = icsResponse("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n", "tech-forward.ics");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Content-Type"), "text/calendar; charset=utf-8");
    assert.equal(res.headers.get("Content-Disposition"), 'inline; filename="tech-forward.ics"');
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    assert.equal(await res.text(), "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n");
  });

  it("personal calendar feed includes non-break plenaries and chosen breakouts, excluding breaks", async () => {
    const jana = await data.getAttendeeByEmail("ev-techforward-2027", "jana@techforward.example");
    assert.ok(jana);

    const reg = await data.register(jana.id, "s-5");
    assert.equal(reg.ok, true);

    const feedRes = await app.request(`/api/calendar/${jana.token}.ics`);
    assert.equal(feedRes.status, 200);
    assert.match(feedRes.headers.get("content-type") ?? "", /^text\/calendar/);

    const lines = unfoldIcs(await feedRes.text());
    const uids = new Set(lines.filter((l) => l.startsWith("UID:")).map((l) => l.slice(4)));

    // Plenary keynote (s-2) and registered breakout (s-5) are included; coffee break plenary (s-1) and unpicked breakout (s-6) are not.
    assert.equal(uids.has("s-2@tech-forward.beyond-agenda"), true, "plenary keynote should be in personal feed");
    assert.equal(uids.has("s-5@tech-forward.beyond-agenda"), true, "registered breakout should be in personal feed");
    assert.equal(uids.has("s-1@tech-forward.beyond-agenda"), false, "plenary break should be excluded from personal feed");
    assert.equal(uids.has("s-6@tech-forward.beyond-agenda"), false, "unregistered breakout should be excluded");

    const missingFeed = await app.request("/api/calendar/nonexistent-token.ics");
    assert.equal(missingFeed.status, 404);

    const singleSessionIcs = await app.request("/api/sessions/s-5/ics");
    assert.equal(singleSessionIcs.status, 200);
    assert.ok(unfoldIcs(await singleSessionIcs.text()).includes("UID:s-5@tech-forward.beyond-agenda"));
  });

  it("rotates the dedicated calendar token and immediately invalidates the old link (#30)", async () => {
    const { authenticatedCookie } = await import("./helpers/auth");

    // Unauthenticated rotation is rejected with 401
    const unauth = await app.request("/api/me/calendar/rotate", { method: "POST" });
    assert.equal(unauth.status, 401);

    // Newly created attendees get a dedicated calendarToken distinct from attendee.token
    const created = await data.createAttendee({
      eventId: "ev-techforward-2027",
      email: "cal-rotator@techforward.example",
      name: "Calendar Rotator",
      country: "Slovakia",
      isExternal: false,
      role: "attendee",
    });
    assert.ok(created.calendarToken, "new attendee must receive a dedicated calendarToken");
    assert.notEqual(created.calendarToken, created.token, "calendarToken must be separate from attendee.token");
    assert.equal((await app.request(`/api/calendar/${created.calendarToken}.ics`)).status, 200);
    assert.equal((await app.request(`/api/calendar/${created.token}.ics`)).status, 404, "non-calendar token must not serve feed once calendarToken exists");

    // Rotate Jana's calendar link via POST /api/me/calendar/rotate
    const janaCookie = await authenticatedCookie("jana@techforward.example");
    const meBeforeRes = await app.request("/api/me", { headers: { cookie: janaCookie } });
    assert.equal(meBeforeRes.status, 200);
    const meBefore = (await meBeforeRes.json()) as { attendee: Record<string, unknown> };
    assert.equal("token" in meBefore.attendee, false);
    assert.equal("calendarToken" in meBefore.attendee, false);
    const oldPath = meBefore.attendee.calendarPath as string;
    assert.equal((await app.request(oldPath)).status, 200);

    const rot1 = await app.request("/api/me/calendar/rotate", {
      method: "POST",
      headers: { cookie: janaCookie },
    });
    assert.equal(rot1.status, 200);
    const { calendarPath: newPath1 } = (await rot1.json()) as { calendarPath: string };
    assert.match(newPath1, /^\/api\/calendar\/[a-f0-9]{48}\.ics$/);
    assert.notEqual(newPath1, oldPath);

    // Old link stops working immediately; new link serves valid iCalendar; login session stays valid
    assert.equal((await app.request(oldPath)).status, 404, "old calendar link must return 404 after rotation");
    const newFeedRes = await app.request(newPath1);
    assert.equal(newFeedRes.status, 200);
    assert.match(newFeedRes.headers.get("content-type") ?? "", /^text\/calendar/);

    const meAfterRes = await app.request("/api/me", { headers: { cookie: janaCookie } });
    assert.equal(meAfterRes.status, 200);
    const meAfter = (await meAfterRes.json()) as { attendee: { calendarPath: string } };
    assert.equal(meAfter.attendee.calendarPath, newPath1);

    // Second rotation invalidates the first rotated link too
    const rot2 = await app.request("/api/me/calendar/rotate", {
      method: "POST",
      headers: { cookie: janaCookie },
    });
    assert.equal(rot2.status, 200);
    const { calendarPath: newPath2 } = (await rot2.json()) as { calendarPath: string };
    assert.notEqual(newPath2, newPath1);
    assert.equal((await app.request(newPath1)).status, 404);
    assert.equal((await app.request(newPath2)).status, 200);
  });
});
