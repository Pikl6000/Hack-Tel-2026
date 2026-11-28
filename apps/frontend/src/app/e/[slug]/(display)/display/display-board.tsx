"use client";

import Image from "next/image";
import { Info, TriangleAlert, Wifi } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import {
  eventPhase,
  formatIn,
  formatTime,
  getNextByRoom,
  getNowNext,
  minutesBetween,
  type Room,
  type SessionWithStats,
  type Track,
} from "@hacktel/shared";
import { DemoClock } from "@/components/demo-clock";
import type { loadDisplayEvent } from "@/lib/event-context";
import styles from "./display.module.css";
import { useDisplayFeed } from "./use-display-feed";

type DisplayEvent = Awaited<ReturnType<typeof loadDisplayEvent>>;
type DisplayCodes = { event: string; gallery: string; feedback: string };

function subscribeToResize(onResize: () => void) {
  window.addEventListener("resize", onResize);
  return () => window.removeEventListener("resize", onResize);
}

function getScale() {
  return Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
}

function isEventWide(session: SessionWithStats) {
  return session.plenary || session.type === "break" || session.type === "networking";
}

function countdown(now: Date, start: string) {
  return formatIn(Math.max(0, minutesBetween(now, new Date(start))));
}

export function DisplayBoard({ initial, showDemo, codes }: {
  initial: DisplayEvent;
  showDemo: boolean;
  codes: DisplayCodes;
}) {
  const { event, rooms, speakers, tracks } = initial;
  const { sessions, announcements, clock, now: isoNow, reconnecting, refresh } = useDisplayFeed(event.slug, initial);
  const scale = useSyncExternalStore(subscribeToResize, getScale, () => 1);
  const [demoVisible, setDemoVisible] = useState(showDemo);
  const [cursorVisible, setCursorVisible] = useState(true);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]")) return;
      const key = e.key.toLowerCase();
      if (key === "d") setDemoVisible((visible) => !visible);
      if (key === "f") {
        const action = document.fullscreenElement
          ? document.exitFullscreen()
          : document.documentElement.requestFullscreen?.();
        void action?.catch(() => {});
      }
    }

    let hideCursor: number;
    function showCursor() {
      setCursorVisible(true);
      window.clearTimeout(hideCursor);
      hideCursor = window.setTimeout(() => setCursorVisible(false), 3000);
    }

    showCursor();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointermove", showCursor);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointermove", showCursor);
      window.clearTimeout(hideCursor);
    };
  }, []);

  const now = new Date(isoNow);
  const phase = eventPhase(event, now);
  const { current, next } = getNowNext(sessions, now);
  const nextByRoom = getNextByRoom(sessions, now);
  const milestones = sessions.filter(isEventWide).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const milestone = milestones.find((session) => Date.parse(session.start) > now.getTime());
  const reception = milestones.find((session) => session.type === "networking" && Date.parse(session.end) > now.getTime());
  const roomById = new Map(rooms.map((room) => [room.id, room]));
  const trackById = new Map(tracks.map((track) => [track.id, track]));
  const speakerById = new Map(speakers.map((speaker) => [speaker.id, speaker.name]));
  const time = (iso: string) => formatTime(iso, event.timezone);
  const date = new Intl.DateTimeFormat("en-GB", {
    weekday: "long", day: "numeric", month: "long", timeZone: event.timezone,
  }).format(now);
  const eventDay = new Intl.DateTimeFormat("sv-SE", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: event.timezone,
  }).format(new Date(event.start));
  const initials = event.name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join("");
  const latest = announcements.reduce<DisplayEvent["announcements"][number] | undefined>((result, announcement) =>
    !result || Date.parse(announcement.createdAt) > Date.parse(result.createdAt) ? announcement : result,
  undefined);
  const longAnnouncement = (latest?.message.length ?? 0) > 150;

  let status = "Between sessions";
  if (current.length === 1) {
    status = `${current[0].title} · until ${time(current[0].end)}`;
  } else if (current.length > 1) {
    const starts = current.filter((session) => !isEventWide(session)).map((session) => Date.parse(session.start));
    const latestStart = Math.max(...starts);
    const slotStarts = new Set(sessions.filter((session) => !isEventWide(session) && Date.parse(session.start) <= latestStart)
      .map((session) => Date.parse(session.start)));
    const slotEnd = current.filter((session) => Date.parse(session.start) === latestStart)
      .sort((a, b) => Date.parse(a.end) - Date.parse(b.end))[0]?.end;
    status = slotEnd ? `Breakout ${slotStarts.size} · until ${time(slotEnd)}` : "Sessions in progress";
  }

  return (
    <div className={styles.board} style={{ "--scale": scale } as CSSProperties}
      data-cursor={cursorVisible || demoVisible} data-long-announcement={longAnnouncement}>
      <Globe />
      <header className={styles.header}>
        <div className={styles.brand}>
          <h1 className={styles.eventName}><span aria-hidden="true">{initials}</span>{event.name}</h1>
          {phase === "during" && (
            <div className={styles.status}>
              {current.length > 0 && <span className={styles.livePill}><i aria-hidden="true" />LIVE NOW</span>}
              <span className={styles.statusText}>{status}</span>
            </div>
          )}
        </div>
        <div className={styles.clock}>
          <time dateTime={isoNow}>{time(isoNow)}</time>
          <span>{date} · {event.venue.name}</span>
        </div>
      </header>

      {phase === "after" ? (
        <main className={styles.hero}>
          <h2>Thank you for joining us!</h2>
          <div className={styles.afterLinks}>
            <figure><QrCode src={codes.gallery} size={192} label="Photo gallery" /><figcaption>Photo gallery</figcaption></figure>
            <figure><QrCode src={codes.feedback} size={192} label="Session feedback" /><figcaption>Session feedback</figcaption></figure>
          </div>
        </main>
      ) : phase === "before" || current.length === 0 ? (
        <main className={styles.hero}>
          {phase === "before" ? (
            <>
              <p className={styles.eyebrow}>Doors open at {time(event.start)} · {event.venue.name}</p>
              <h2>Welcome to {event.name}</h2>
              <p className={styles.countdown}>{countdown(now, event.start)} to go</p>
            </>
          ) : <h2>Between sessions</h2>}
          {next.length > 0 && (
            <div className={styles.preview}>
              <p className={styles.eyebrow}>{phase === "before" ? "First on the schedule" : "Coming up"} · {time(next[0].start)}</p>
              <ul>
                {next.map((session) => (
                  <li key={session.id}><strong>{session.title}</strong><span>{roomById.get(session.roomId)?.name}</span></li>
                ))}
              </ul>
            </div>
          )}
        </main>
      ) : (
        <main className={styles.rooms} style={{ "--columns": Math.min(4, current.length) } as CSSProperties}>
          {current.map((session) => (
            <RoomCard
              key={session.id}
              session={session}
              room={roomById.get(session.roomId)}
              track={trackById.get(session.trackId ?? "")}
              speakers={session.speakerIds.map((id) => speakerById.get(id)).filter(Boolean).join(" · ")}
              next={nextByRoom.get(session.roomId)}
              now={now}
              time={time}
              hero={current.length === 1}
            />
          ))}
        </main>
      )}

      <footer className={styles.footer}>
        <div className={`${styles.footerTile} ${styles.milestone}`}>
          <strong className={styles.milestoneCount}>
            {phase === "after" ? time(event.end) : countdown(now, milestone?.start ?? event.end)}
          </strong>
          <div>
            <strong>{phase === "after" ? "Event closed" : milestone?.title ?? "Event ends"}</strong>
            {milestone && phase !== "after" && (
              <p>{[roomById.get(milestone.roomId)?.name, `${time(milestone.start)}–${time(milestone.end)}`].filter(Boolean).join(" · ")}</p>
            )}
          </div>
        </div>
        <div className={`${styles.footerTile} ${styles.announcement}`} data-warning={latest?.level === "warning"}>
          {latest?.level === "warning"
            ? <TriangleAlert aria-hidden="true" className={styles.footerIcon} />
            : <Info aria-hidden="true" className={styles.footerIcon} />}
          <div><strong>{latest?.level === "warning" ? "Important announcement" : "Announcement"}</strong><p>{latest?.message ?? "No announcements"}</p></div>
        </div>
        <div className={styles.footerTile}>
          {event.wifi ? <Wifi aria-hidden="true" className={styles.footerIcon} /> : <Info aria-hidden="true" className={styles.footerIcon} />}
          <div>
            <strong>{event.wifi ? `Wi-Fi: ${event.wifi.ssid}` : event.venue.name}</strong>
            {event.wifi ? (
              <>
                {event.wifi.password && <p>Password: {event.wifi.password}</p>}
                {reception && <p>{reception.title} · {roomById.get(reception.roomId)?.name ?? event.venue.name} · {time(reception.start)}</p>}
              </>
            ) : <p>{event.venue.address}</p>}
          </div>
          <QrCode src={codes.event} size={80} label="Event website" />
        </div>
      </footer>

      {reconnecting && <p role="status" className={styles.reconnect}>Reconnecting…</p>}
      {demoVisible && (
        <div className={styles.demo}>
          <DemoClock day={eventDay} current={isoNow} overridden={clock.overridden} timeZone={event.timezone} onChange={refresh} />
        </div>
      )}
    </div>
  );
}

function RoomCard({ session, room, track, speakers, next, now, time, hero }: {
  session: SessionWithStats;
  room?: Room;
  track?: Track;
  speakers: string;
  next?: SessionWithStats;
  now: Date;
  time: (iso: string) => string;
  hero: boolean;
}) {
  const { going, capacity, waitlist } = session.stats;
  const occupancy = capacity > 0 ? going / capacity : 0;
  const tone = occupancy >= 0.9 ? "full" : occupancy >= 0.7 ? "busy" : "ok";

  return (
    <article className={styles.roomCard} data-track={track?.id} data-hero={hero}
      style={{ "--custom-track": track?.color } as CSSProperties}>
      <div className={styles.roomHeading}>
        <strong>{room?.name ?? "Venue"}</strong>
        {room?.floor && <span>{room.floor}</span>}
      </div>
      {track && <p className={styles.trackName}>{track.name}</p>}
      <h2>{session.title}</h2>
      {speakers && <p className={styles.speakers}>{speakers}</p>}
      {hero && session.description && <p className={styles.description}>{session.description}</p>}
      {!session.plenary && capacity > 0 && (
        <div className={styles.capacity} data-tone={tone}>
          <div className={styles.capacityTrack} aria-hidden="true">
            <div style={{ width: `${Math.min(100, occupancy * 100)}%` }} />
          </div>
          <p>{occupancy >= 1 ? `Full · ${waitlist} waiting` : `${capacity - going} seats free of ${capacity}`}</p>
        </div>
      )}
      <div className={styles.next}>
        <strong>{next ? `Next · ${time(next.start)} · in ${countdown(now, next.start)}` : "Next"}</strong>
        <p>{next?.title ?? "No more sessions in this room"}</p>
      </div>
    </article>
  );
}

function QrCode({ src, size, label }: { src: string; size: number; label: string }) {
  return <Image unoptimized src={src} alt={`QR code for ${label.toLowerCase()}`} width={size} height={size} className={styles.qr} />;
}

function Globe() {
  return (
    <svg aria-hidden="true" className={styles.globe} width="1100" height="1100" viewBox="0 0 1100 1100">
      <defs>
        <radialGradient id="venue-glow">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity=".22" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="550" cy="550" r="548" fill="url(#venue-glow)" />
      <g fill="none" stroke="var(--accent)" strokeOpacity=".35" strokeWidth="1.5">
        <circle cx="550" cy="550" r="420" />
        <ellipse cx="550" cy="550" rx="420" ry="146" />
        <ellipse cx="550" cy="550" rx="420" ry="290" />
        <ellipse cx="550" cy="550" rx="146" ry="420" />
        <ellipse cx="550" cy="550" rx="290" ry="420" />
      </g>
      <g fill="var(--accent-text)">
        <circle cx="270" cy="400" r="6" />
        <circle cx="700" cy="260" r="6" />
        <circle cx="860" cy="620" r="6" />
        <circle cx="400" cy="800" r="6" />
      </g>
      <path d="M270 400 Q480 220 700 260 T860 620 Q640 860 400 800" fill="none"
        stroke="var(--accent-text)" strokeOpacity=".6" strokeWidth="2" />
    </svg>
  );
}
