import { tool } from "ai";
import { z } from "zod";
import {
  type Attendee,
  CHAT_MAX_CARDS,
  type ChatCard,
  ChatCardSchema,
  type EventConfig,
  type Material,
  type Room,
  type SessionWithStats,
  type Speaker,
  eventPhase,
  formatDate,
  formatRange,
  getNowNext,
} from "@hacktel/shared";
import { data } from "../data";
import { ragEnabled } from "./config";
import { embedQuery } from "./indexer";
import { slidesText } from "./slides";
import { listMaterials, searchChunks } from "./vector-store";

/**
 * Tools the assistant may call (#23). Every tool is bound to the event of the
 * signed-in attendee: the event id is never a tool parameter, so the model
 * cannot read another event's data however it is prompted.
 */
/** `clockOverridden`: the demo clock is on (getNow(c).overridden), see visibleAnnouncements. */
export type ChatContext = { event: EventConfig; attendee: Attendee; now: Date; clockOverridden?: boolean };

/** Event data loaded once per question and shared by all tools. */
/**
 * Announcements participants can see at `now`, in the adapter's order (pinned first).
 * Same rule as GET /api/events/:slug/announcements: scheduled posts appear at their
 * time on the (demo) clock; with the demo clock on, posts created later on it are hidden too.
 */
async function visibleAnnouncements(eventId: string, now: Date, clockOverridden: boolean) {
  const list = await data.listAnnouncements(eventId, now.toISOString());
  return clockOverridden ? list.filter((a) => Date.parse(a.publishAt ?? a.createdAt) <= now.getTime()) : list;
}

export async function loadEventData(eventId: string, now: Date, clockOverridden = false) {
  const [sessions, rooms, tracks, speakers, announcements, materials] = await Promise.all([
    data.listSessions(eventId),
    data.listRooms(eventId),
    data.listTracks(eventId),
    data.listSpeakers(eventId),
    visibleAnnouncements(eventId, now, clockOverridden),
    ragEnabled() ? listMaterials(eventId).catch(() => [] as Material[]) : Promise.resolve([] as Material[]),
  ]);
  return { sessions, rooms, tracks, speakers, announcements, materials };
}
export type EventData = Awaited<ReturnType<typeof loadEventData>>;

const MAX_ITEMS = 25;
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
const matches = (query: string | undefined, ...fields: (string | undefined)[]) =>
  !query || norm(fields.filter(Boolean).join(" ")).includes(norm(query.trim()));

function roomStatus(room: Room, sessions: SessionWithStats[], now: Date) {
  const inRoom = sessions.filter((s) => s.roomId === room.id).sort((a, b) => a.start.localeCompare(b.start));
  const t = now.getTime();
  const current = inRoom.find((s) => Date.parse(s.start) <= t && t < Date.parse(s.end));
  const next = inRoom.find((s) => Date.parse(s.start) > t);
  return { status: current ? "live" : next ? "scheduled" : "idle", current, next } as const;
}

export function createChatTools(ctx: ChatContext) {
  const { event, attendee, now } = ctx;
  const tz = event.timezone;
  let cache: Promise<EventData> | undefined;
  const load = () => (cache ??= loadEventData(event.id, now, ctx.clockOverridden));
  const cards: ChatCard[] = [];

  const time = (s: { start: string; end: string }) => formatRange(s.start, s.end, tz);
  const describe = (s: SessionWithStats, d: EventData) => ({
    id: s.id,
    title: s.title,
    type: s.type,
    time: time(s),
    date: formatDate(s.start, tz),
    room: d.rooms.find((r) => r.id === s.roomId)?.name,
    track: d.tracks.find((t) => t.id === s.trackId)?.name,
    speakers: s.speakerIds.map((id) => d.speakers.find((sp) => sp.id === id)?.name).filter(Boolean),
    language: s.language,
    plenary: s.plenary,
    seats: { going: s.stats.going, capacity: s.stats.capacity, checkedIn: s.stats.checkedIn },
  });
  const speakerSummary = (sp: Speaker) => ({
    id: sp.id,
    name: sp.name,
    title: sp.title,
    company: sp.company,
    country: sp.country,
  });

  const tools = {
    get_event_info: tool({
      description:
        "Event overview and practical info: dates, venue and address, wifi, getting there, registration desk, accessibility and other info entries. Also the current local time and event phase.",
      inputSchema: z.object({}),
      execute: async () => ({
        name: event.name,
        tagline: event.tagline,
        description: event.description,
        date: formatDate(event.start, tz),
        time: time(event),
        timezone: tz,
        nowLocal: `${formatDate(now.toISOString(), tz)} ${formatRange(now.toISOString(), now.toISOString(), tz).split("–")[0]}`,
        phase: eventPhase(event, now),
        venue: { name: event.venue.name, address: event.venue.address },
        wifi: event.wifi,
        languages: event.languages,
        info: event.info,
      }),
    }),

    get_now_and_next: tool({
      description: "Sessions running right now and the next ones to start, with rooms and occupancy.",
      inputSchema: z.object({}),
      execute: async () => {
        const d = await load();
        const { current, next } = getNowNext(d.sessions, now);
        return { current: current.map((s) => describe(s, d)), next: next.map((s) => describe(s, d)) };
      },
    }),

    find_sessions: tool({
      description:
        "Search the agenda. All filters are optional and combined. Use `query` for words in title, description, speaker or track names. For topics by meaning (e.g. 'talks about AI') also try search_content.",
      inputSchema: z.object({
        query: z.string().max(200).optional(),
        roomId: z.string().optional(),
        speakerId: z.string().optional(),
        type: z.enum(["keynote", "talk", "workshop", "panel", "break", "networking"]).optional(),
        upcomingOnly: z.boolean().optional().describe("Only sessions that have not ended yet"),
      }),
      execute: async ({ query, roomId, speakerId, type, upcomingOnly }) => {
        const d = await load();
        const list = d.sessions
          .filter((s) => (!roomId || s.roomId === roomId) && (!speakerId || s.speakerIds.includes(speakerId)))
          .filter((s) => (!type || s.type === type) && (!upcomingOnly || Date.parse(s.end) > now.getTime()))
          .filter((s) => {
            const names = s.speakerIds.map((id) => d.speakers.find((sp) => sp.id === id)?.name);
            const track = d.tracks.find((t) => t.id === s.trackId)?.name;
            return matches(query, s.title, s.description, track, ...names);
          })
          .sort((a, b) => a.start.localeCompare(b.start));
        return { count: list.length, sessions: list.slice(0, MAX_ITEMS).map((s) => describe(s, d)) };
      },
    }),

    get_session: tool({
      description: "Full details of one session: description, speakers, room, seats, slides, recording and materials.",
      inputSchema: z.object({ sessionId: z.string() }),
      execute: async ({ sessionId }) => {
        const d = await load();
        const s = d.sessions.find((x) => x.id === sessionId);
        if (!s) return { error: "No such session in this event" };
        return {
          ...describe(s, d),
          description: s.description,
          speakers: s.speakerIds.map((id) => d.speakers.find((sp) => sp.id === id)).filter(Boolean).map((sp) => speakerSummary(sp!)),
          hasSlides: Boolean(s.slidesUrl),
          hasRecording: Boolean(s.recordingUrl),
          materials: d.materials.filter((m) => m.sessionId === s.id).map((m) => ({ id: m.id, title: m.title })),
          status: Date.parse(s.end) <= now.getTime() ? "ended" : Date.parse(s.start) <= now.getTime() ? "live" : "upcoming",
        };
      },
    }),

    get_rooms: tool({
      description: "All rooms with floor, directions, capacity and live status: what runs there now, how full it is, and what is next.",
      inputSchema: z.object({ query: z.string().max(100).optional().describe("Part of a room name") }),
      execute: async ({ query }) => {
        const d = await load();
        return d.rooms
          .filter((r) => matches(query, r.name))
          .map((r) => {
            const st = roomStatus(r, d.sessions, now);
            return {
              id: r.id,
              name: r.name,
              floor: r.floor,
              directions: r.description,
              capacity: r.capacity,
              status: st.status,
              now: st.current && { ...describe(st.current, d), occupancy: `${st.current.stats.checkedIn}/${st.current.stats.capacity} checked in` },
              next: st.next && describe(st.next, d),
            };
          });
      },
    }),

    find_speakers: tool({
      description: "Speakers with their role, company, short bio and sessions.",
      inputSchema: z.object({ query: z.string().max(100).optional().describe("Name, company or topic word") }),
      execute: async ({ query }) => {
        const d = await load();
        return d.speakers
          .filter((sp) => matches(query, sp.name, sp.company, sp.title, sp.bio))
          .slice(0, MAX_ITEMS)
          .map((sp) => ({
            ...speakerSummary(sp),
            bio: sp.bio.slice(0, 400),
            sessions: d.sessions.filter((s) => s.speakerIds.includes(sp.id)).map((s) => ({ id: s.id, title: s.title, time: time(s) })),
          }));
      },
    }),

    get_announcements: tool({
      description: "Current announcements from the organizers, pinned ones first, then newest.",
      inputSchema: z.object({}),
      execute: async () => {
        const d = await load();
        // Keep the adapter's order (pinned first, then by publish time).
        return d.announcements.slice(0, 10).map((a) => {
          const at = a.publishAt ?? a.createdAt;
          return { id: a.id, message: a.message, level: a.level, pinned: Boolean(a.pinned), at: `${formatDate(at, tz)} ${formatRange(at, at, tz).split("–")[0]}` };
        });
      },
    }),

    get_my_agenda: tool({
      description: "Sessions the signed-in attendee registered for (their personal agenda), in time order.",
      inputSchema: z.object({}),
      execute: async () => {
        const [d, regs] = await Promise.all([load(), data.listRegistrations(attendee.id)]);
        return regs
          .map((r) => ({ r, s: d.sessions.find((s) => s.id === r.sessionId) }))
          .filter((x) => x.s)
          .sort((a, b) => a.s!.start.localeCompare(b.s!.start))
          .map(({ r, s }) => ({ ...describe(s!, d), status: r.status }));
      },
    }),

    list_materials: tool({
      description: "Presentations and other materials of the event (the archive), with the session they belong to.",
      inputSchema: z.object({}),
      execute: async () => {
        const d = await load();
        const files = d.materials.map((m) => ({
          id: m.id,
          title: m.title,
          description: m.description,
          sessionId: m.sessionId,
          session: d.sessions.find((s) => s.id === m.sessionId)?.title,
          hasText: Boolean(m.extractedText),
        }));
        const slides = d.sessions
          .filter((s) => s.slidesUrl || s.recordingUrl)
          .map((s) => ({ sessionId: s.id, session: s.title, slides: Boolean(s.slidesUrl), recording: Boolean(s.recordingUrl) }));
        return { materials: files, sessionsWithSlidesOrRecording: slides };
      },
    }),

    ...(ragEnabled()
      ? {
          search_content: tool({
            description:
              "Semantic search over slide text (session slides and materials) and session descriptions. Use it for questions about what was presented or said, or for topics by meaning. Returns the most relevant passages; source is material (id = material id), slides (id = session id) or session (id = session id).",
            inputSchema: z.object({
              query: z.string().min(2).max(300),
              materialId: z.string().optional().describe("Only search inside this material"),
              sessionId: z.string().optional().describe("Only search inside the slides of this session"),
            }),
            execute: async ({ query, materialId, sessionId }) => {
              const filter = materialId
                ? { sourceType: "material" as const, sourceId: materialId }
                : sessionId
                  ? { sourceType: "slides" as const, sourceId: sessionId }
                  : undefined;
              const hits = await searchChunks(event.id, await embedQuery(query), 6, filter);
              return hits.map((h) => ({ source: h.sourceType, id: h.sourceId, part: h.chunkIndex, score: Number(h.score.toFixed(3)), text: h.content }));
            },
          }),

          get_slides_text: tool({
            description:
              "Full slide text of one presentation, for summaries: pass materialId for a material, or sessionId for the slides of a session. Summarize in your answer; nothing is stored.",
            inputSchema: z.object({ materialId: z.string().optional(), sessionId: z.string().optional() }),
            execute: async ({ materialId, sessionId }) => {
              const d = await load();
              if (materialId) {
                const m = d.materials.find((x) => x.id === materialId);
                if (!m) return { error: "No such material in this event" };
                return { materialId: m.id, title: m.title, text: (m.extractedText ?? "").slice(0, 15000) || "No slide text available" };
              }
              const s = d.sessions.find((x) => x.id === sessionId);
              if (!s) return { error: "Pass materialId or a sessionId of this event" };
              const text = await slidesText(s.slidesUrl);
              return { sessionId: s.id, title: s.title, text: text?.slice(0, 15000) ?? "This session has no readable slides" };
            },
          }),
        }
      : {}),

    show_cards: tool({
      description:
        "Attach cards under your answer for the items it is about (max 8). Use ids exactly as returned by other tools. Call it once, right before your final answer.",
      inputSchema: z.object({ cards: z.array(ChatCardSchema).max(CHAT_MAX_CARDS) }),
      execute: async ({ cards: picked }) => {
        const d = await load();
        const known = (c: ChatCard) => {
          switch (c.type) {
            case "session": return d.sessions.some((s) => s.id === c.id);
            case "room": return d.rooms.some((r) => r.id === c.id);
            case "speaker": return d.speakers.some((s) => s.id === c.id);
            case "announcement": return d.announcements.some((a) => a.id === c.id);
            case "material": return d.materials.some((m) => m.id === c.id);
            case "info": return event.info.some((i) => i.title === c.title);
          }
        };
        const accepted = picked.filter(known);
        for (const c of accepted) {
          const key = JSON.stringify(c);
          if (cards.length < CHAT_MAX_CARDS && !cards.some((x) => JSON.stringify(x) === key)) cards.push(c);
        }
        return { shown: accepted.length, rejected: picked.length - accepted.length };
      },
    }),
  };

  return { tools, cards, load };
}
