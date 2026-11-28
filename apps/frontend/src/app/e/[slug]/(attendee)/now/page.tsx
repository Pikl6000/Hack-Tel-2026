import Link from "next/link";
import { MapPin, Monitor } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { CapacityBar } from "@/components/capacity-bar";
import { DemoClock } from "@/components/demo-clock";
import { Time, TimeRange } from "@/components/tz";
import { Badge } from "@/components/ui/badge";
import { loadEvent } from "@/lib/event-context";
import { getNowNext } from "@hacktel/shared";
import { eventPhase, formatIn, formatTime, minutesBetween } from "@hacktel/shared";
import type { SessionWithStats } from "@hacktel/shared";

export default async function NowPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, rooms, now, registrations, clockOverridden: overridden } = await loadEvent(slug);
  const { current, next } = getNowNext(sessions, now);
  const phase = eventPhase(event, now);
  const roomName = new Map(rooms.map((r) => [r.id, r.name]));
  const mine = new Set(registrations.map((r) => r.sessionId));

  const card = (s: SessionWithStats, live: boolean) => (
    <Link
      key={s.id}
      href={`/e/${slug}/sessions/${s.id}`}
      className={`flex flex-col gap-2 rounded-xl border p-4 hover:bg-muted/50 ${mine.has(s.id) ? "ring-2 ring-primary/60" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <TimeRange start={s.start} end={s.end} className="text-sm text-muted-foreground" />
        <div className="flex gap-1">
          {mine.has(s.id) && <Badge variant="secondary">★ Yours</Badge>}
          {live && <Badge variant="destructive">LIVE</Badge>}
        </div>
      </div>
      <p className="font-semibold leading-snug">{s.title}</p>
      <p className="flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="size-3.5" /> {roomName.get(s.roomId)}</p>
      {!s.plenary && <CapacityBar stats={s.stats} />}
    </Link>
  );

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={20} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium uppercase tracking-widest text-primary">{formatTime(now.toISOString(), event.timezone)} · event time</p>
          <h1 className="text-3xl font-bold tracking-tight">Now &amp; next</h1>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <DemoClock day={event.start.slice(0, 10)} current={now.toISOString()} overridden={overridden} timeZone={event.timezone} />
          <Link
            href={`/e/${slug}/display`}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#3A3A48] bg-[#0A0A0F] px-4 text-sm font-semibold text-[#F5F5F7] hover:bg-[#15151C]"
          >
            <Monitor aria-hidden="true" className="size-[18px]" /> Open TV view
          </Link>
        </div>
      </div>

      {phase === "before" && (
        <p className="rounded-xl bg-muted p-4 text-muted-foreground">
          The event hasn’t started yet. Doors open at <Time iso={event.start} /> on {new Date(event.start).toLocaleDateString("en-GB")}. Use the demo clock to preview the day.
        </p>
      )}
      {phase === "after" && <p className="rounded-xl bg-muted p-4 text-muted-foreground">That’s a wrap! Check the gallery and leave feedback on the sessions you attended.</p>}

      {current.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Happening now</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{current.map((s) => card(s, true))}</div>
        </section>
      )}

      {next.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">
            Up next <span className="font-normal text-muted-foreground">· in {formatIn(minutesBetween(now, new Date(next[0].start)))}</span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{next.map((s) => card(s, false))}</div>
        </section>
      )}
    </div>
  );
}
