import Link from "next/link";
import { CalendarDays, Clock, MapPin, Monitor, Radio } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { CapacityBar } from "@/components/capacity-bar";
import { DemoClock } from "@/components/demo-clock";
import { LivePill, TrackBadge, TypeBadge } from "@/components/tf/badges";
import { EmptyState } from "@/components/tf/empty-state";
import { trackKey } from "@/components/tf/track";
import { Time, TimeRange } from "@/components/tz";
import { loadEvent } from "@/lib/event-context";
import { eventPhase, formatIn, formatTime, getNowNext, minutesBetween } from "@hacktel/shared";
import type { SessionWithStats } from "@hacktel/shared";
import { cn } from "@/lib/utils";

export default async function NowPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, rooms, tracks, me, now, registrations, clockOverridden: overridden } = await loadEvent(slug);
  const { current, next } = getNowNext(sessions, now);
  const phase = eventPhase(event, now);
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const trackById = new Map(tracks.map((t) => [t.id, t]));
  const mine = new Map(registrations.map((r) => [r.sessionId, r.status]));

  const card = (s: SessionWithStats, live: boolean) => {
    const room = roomById.get(s.roomId);
    const track = s.trackId ? trackById.get(s.trackId) : undefined;
    const status = mine.get(s.id);
    const own = !!status && status !== "waitlist";
    const nextInRoom = sessions.filter((other) => other.roomId === s.roomId && Date.parse(other.start) >= Date.parse(s.end)).sort((a, b) => a.start.localeCompare(b.start))[0];
    return (
      <article key={s.id} className={cn("tf-session", live && "tf-session--live", live && own && "tf-session--mine")} data-track={trackKey(s.trackId)}>
        <header className="flex items-center justify-between gap-2">
          <div><h3 className="tf-overline">{room?.name ?? "[ROOM]"}</h3>{room?.floor && <p className="mt-1 text-xs text-tf-text-3">{room.floor}</p>}</div>
          {live ? <LivePill /> : <span className="tf-badge tf-badge--outline">Up next</span>}
        </header>
        <div className="tf-session__badges"><TypeBadge type={s.type} />{track && <TrackBadge trackId={track.id} name={track.name} />}</div>
        <Link href={`/e/${slug}/sessions/${s.id}`} className="tf-session__title hover:underline">{s.title}</Link>
        <div className="tf-session__meta"><span><Clock aria-hidden /><TimeRange start={s.start} end={s.end} /></span><span><MapPin aria-hidden />{room?.name}{room?.floor && ` · ${room.floor}`}</span></div>
        {own && <span className={cn("tf-badge self-start", status === "checked_in" ? "tf-badge--checked" : "tf-badge--mine")}>★ {status === "checked_in" ? "You’re here · checked in" : "In my agenda"}</span>}
        {status === "waitlist" && <span className="tf-badge tf-badge--wait self-start">On waitlist</span>}
        {!s.plenary ? <CapacityBar stats={s.stats} /> : <p className="text-sm text-tf-text-2">Open to everyone · no registration needed</p>}
        {live && nextInRoom && <div className="mt-auto flex items-start gap-2 border-t border-tf-line pt-3 text-sm"><Time iso={nextInRoom.start} className="tf-num shrink-0 font-bold" /><Link href={`/e/${slug}/sessions/${nextInRoom.id}`} className="text-tf-text-2 hover:underline">{nextInRoom.title}</Link>{mine.has(nextInRoom.id) && <span aria-label="In my agenda" className="ml-auto text-tf-accent-text">★</span>}</div>}
      </article>
    );
  };

  return (
    <>
      <AutoRefresh seconds={20} />
      <header className="border-b border-tf-line bg-tf-surface py-6 min-[900px]:py-10">
        <div className="tf-container">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <h1 className="text-[32px] leading-tight font-extrabold tracking-tight min-[900px]:text-5xl">Now &amp; next</h1>
              <p className="text-sm text-tf-text-3 min-[900px]:text-[17px]">{current.length ? "Find your room. Seat counts update live." : phase === "after" ? "The day’s sessions have finished." : "See what’s happening and where to go next."}</p>
            </div>
            <div className="flex items-center gap-3"><Radio className="size-5 text-tf-accent-text" aria-hidden /><div><p className="tf-num text-[32px] leading-none font-extrabold tracking-tight min-[900px]:text-5xl">{formatTime(now.toISOString(), event.timezone)}</p><p className="mt-1 text-xs text-tf-text-3">Event time · {event.timezone}</p></div></div>
          </div>
        </div>
      </header>
      <div className="py-6 min-[900px]:py-10">
        <div className="tf-container">
          <div className="space-y-8 min-[900px]:space-y-10">
            {phase === "before" && <div className="rounded-xl border border-tf-info-text/20 bg-tf-info-bg p-4 text-sm text-tf-info-text">The event hasn’t started yet. Doors open at <Time iso={event.start} /> on {new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: event.timezone }).format(new Date(event.start))}.</div>}
            {phase === "after" && <EmptyState icon={<CalendarDays />} title="That’s a wrap" action={<Link className="tf-btn tf-btn--secondary" href={`/e/${slug}/gallery`}>See the photos</Link>}>Check the gallery and leave feedback on the sessions you attended.</EmptyState>}
            {current.length > 0 && <section className="space-y-4"><h2 className="text-[22px] font-extrabold tracking-tight min-[900px]:text-[28px]">Happening now</h2><div className="grid gap-4 min-[600px]:grid-cols-2 min-[1100px]:grid-cols-3">{current.map((s) => card(s, true))}</div></section>}
            {phase === "during" && !current.length && <EmptyState icon={<Clock />} title="A moment between sessions">Your next sessions are coming up. Check the time and room below.</EmptyState>}
            {next.length > 0 && <section className="space-y-4"><h2 className="text-[22px] font-extrabold tracking-tight min-[900px]:text-[28px]">Up next <span className="text-base font-medium text-tf-text-3">· in {formatIn(minutesBetween(now, new Date(next[0].start)))}</span></h2><div className="grid gap-4 min-[600px]:grid-cols-2 min-[1100px]:grid-cols-3">{next.map((s) => card(s, false))}</div></section>}
            {phase === "before" && !next.length && <EmptyState icon={<CalendarDays />} title="The programme is on its way" action={<Link href={`/e/${slug}/agenda`} className="tf-btn tf-btn--secondary">View agenda</Link>}>Check the agenda for session details.</EmptyState>}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-tf-line pt-5"><div className="flex flex-wrap items-center gap-4"><Link href={`/e/${slug}/agenda`} className="tf-link text-sm">View full agenda →</Link><Link href={`/e/${slug}/display`} className="tf-btn tf-btn--inverse"><Monitor aria-hidden /> Open TV view</Link></div><DemoClock day={event.start.slice(0, 10)} current={now.toISOString()} overridden={overridden} timeZone={event.timezone} canReset={me?.role === "organizer"} /></div>
            {!me && <p className="text-sm text-tf-text-3"><Link href={`/e/${slug}/login?next=${encodeURIComponent(`/e/${slug}/now`)}`} className="tf-link">Sign in</Link> to see your agenda highlighted.</p>}
          </div>
        </div>
      </div>
    </>
  );
}
