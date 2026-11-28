import type { ChatCard, ChatCardView, ChatSessionStatus, EventConfig, SessionWithStats } from "@hacktel/shared";
import type { EventData } from "./tools";

/**
 * Turns the cards the model picked (type + id) into cards with data from the
 * event (docs/AI_CHAT.md). Unknown ids are dropped, so a card can only show
 * what the event really contains.
 */
export function hydrateCards(picked: ChatCard[], event: EventConfig, d: EventData, now: Date): ChatCardView[] {
  const base = `/e/${event.slug}`;
  const t = now.getTime();
  const status = (s: { start: string; end: string }): ChatSessionStatus =>
    Date.parse(s.end) <= t ? "ended" : Date.parse(s.start) <= t ? "live" : "upcoming";
  const sessionRef = (s: SessionWithStats) => ({ sessionId: s.id, title: s.title });

  const out: ChatCardView[] = [];
  for (const c of picked) {
    switch (c.type) {
      case "session": {
        const s = d.sessions.find((x) => x.id === c.id);
        if (!s) break;
        const room = d.rooms.find((r) => r.id === s.roomId);
        const track = d.tracks.find((x) => x.id === s.trackId);
        out.push({
          type: "session",
          id: s.id,
          data: {
            title: s.title,
            type: s.type,
            start: s.start,
            end: s.end,
            status: status(s),
            room: room && { id: room.id, name: room.name, floor: room.floor },
            track: track && { name: track.name, color: track.color },
            speakers: s.speakerIds
              .map((id) => d.speakers.find((sp) => sp.id === id))
              .filter((sp) => sp !== undefined)
              .map((sp) => ({ id: sp.id, name: sp.name })),
            language: s.language,
            plenary: s.plenary,
            seats: { going: s.stats.going, capacity: s.stats.capacity },
            hasSlides: Boolean(s.slidesUrl),
            hasRecording: Boolean(s.recordingUrl),
            href: `${base}/sessions/${s.id}`,
          },
        });
        break;
      }
      case "room": {
        const r = d.rooms.find((x) => x.id === c.id);
        if (!r) break;
        const inRoom = d.sessions.filter((s) => s.roomId === r.id).sort((a, b) => a.start.localeCompare(b.start));
        const current = inRoom.find((s) => status(s) === "live");
        const next = inRoom.find((s) => Date.parse(s.start) > t);
        out.push({
          type: "room",
          id: r.id,
          data: {
            name: r.name,
            floor: r.floor,
            directions: r.description,
            capacity: r.capacity,
            status: current ? "live" : next ? "scheduled" : "idle",
            now: current && { ...sessionRef(current), end: current.end, checkedIn: current.stats.checkedIn, capacity: current.stats.capacity },
            next: next && { ...sessionRef(next), start: next.start },
            href: `${base}/info#rooms`,
          },
        });
        break;
      }
      case "speaker": {
        const sp = d.speakers.find((x) => x.id === c.id);
        if (!sp) break;
        out.push({
          type: "speaker",
          id: sp.id,
          data: {
            name: sp.name,
            title: sp.title,
            company: sp.company,
            country: sp.country,
            photoUrl: sp.photoUrl,
            sessions: d.sessions
              .filter((s) => s.speakerIds.includes(sp.id))
              .sort((a, b) => a.start.localeCompare(b.start))
              .map((s) => ({ id: s.id, title: s.title, start: s.start })),
            href: `${base}/speakers`,
          },
        });
        break;
      }
      case "announcement": {
        const a = d.announcements.find((x) => x.id === c.id);
        if (!a) break;
        out.push({ type: "announcement", id: a.id, data: { message: a.message, level: a.level, createdAt: a.createdAt } });
        break;
      }
      case "material": {
        const m = d.materials.find((x) => x.id === c.id);
        if (!m) break;
        const s = d.sessions.find((x) => x.id === m.sessionId);
        out.push({
          type: "material",
          id: m.id,
          data: {
            title: m.title,
            description: m.description,
            kind: m.kind,
            fileName: m.fileName,
            session: s && { id: s.id, title: s.title },
            href: s ? `${base}/sessions/${s.id}` : undefined,
          },
        });
        break;
      }
      case "info": {
        const i = event.info.find((x) => x.title === c.title);
        if (!i) break;
        out.push({ type: "info", title: i.title, data: { title: i.title, body: i.body, href: `${base}/info` } });
        break;
      }
    }
  }
  return out;
}
