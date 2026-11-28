import Link from "next/link";
import { ArrowRight, CalendarDays, Images, MapPin, Radio, Ticket } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { DemoClock } from "@/components/demo-clock";
import { TimeRange, TzToggle } from "@/components/tz";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadAnnouncements, loadEvent } from "@/lib/event-context";
import { getNowNext } from "@hacktel/shared";
import { eventPhase, formatDate, minutesBetween } from "@hacktel/shared";

export default async function EventHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, rooms, me, now, registrations, clockOverridden: overridden } = await loadEvent(slug);
  const announcements = await loadAnnouncements(slug);
  const phase = eventPhase(event, now);
  const base = `/e/${slug}`;
  const { current, next } = getNowNext(sessions, now);
  const roomName = new Map(rooms.map((r) => [r.id, r.name]));
  const myCount = registrations.length;
  const daysTo = Math.ceil(minutesBetween(now, new Date(event.start)) / 1440);

  return (
    <div className="space-y-8">
      <AutoRefresh seconds={30} />

      <section className="relative overflow-hidden rounded-3xl bg-neutral-950 px-6 py-10 text-white sm:px-10">
        <div className="absolute -right-24 -top-24 size-80 rounded-full bg-primary/40 blur-3xl" aria-hidden />
        <div className="relative space-y-4">
          <p className="text-sm font-medium uppercase tracking-widest text-primary">
            {phase === "before" ? (daysTo > 1 ? `In ${daysTo} days` : "Tomorrow") : phase === "during" ? "Happening now" : "Thank you for coming"}
          </p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">{event.name}</h1>
          <p className="max-w-2xl text-lg text-white/80">{event.tagline}</p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/70">
            <span className="flex items-center gap-1.5"><CalendarDays className="size-4" /> {formatDate(event.start, event.timezone)}</span>
            <span className="flex items-center gap-1.5"><MapPin className="size-4" /> {event.venue.name}, Bratislava</span>
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            {phase === "before" && (
              <Link href={`${base}/agenda`} className={buttonVariants({ size: "lg" })}>
                Build my agenda <ArrowRight />
              </Link>
            )}
            {phase === "during" && (
              <Link href={`${base}/now`} className={buttonVariants({ size: "lg" })}>
                What’s on now <Radio />
              </Link>
            )}
            {phase === "after" && (
              <Link href={`${base}/gallery`} className={buttonVariants({ size: "lg" })}>
                See the photos <Images />
              </Link>
            )}
            {me && (
              <Link href={`${base}/my`} className={buttonVariants({ size: "lg", variant: "outline" }) + " border-white/30 bg-transparent text-white hover:bg-white/10"}>
                <Ticket /> My ticket {myCount > 0 && `· ${myCount} sessions`}
              </Link>
            )}
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <TzToggle at={event.start} />
        <DemoClock day={event.start.slice(0, 10)} current={now.toISOString()} overridden={overridden} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{phase === "during" ? "Now & next" : phase === "before" ? "First up" : "Sessions to revisit"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {(phase === "during" ? [...current, ...next] : phase === "before" ? next : sessions.filter((s) => s.type !== "break").slice(-4))
              .filter((s) => s.type !== "break" || phase === "during")
              .slice(0, 6)
              .map((s) => (
                <Link key={s.id} href={`${base}/sessions/${s.id}`} className="flex items-center justify-between gap-3 rounded-lg border p-3 hover:bg-muted/50">
                  <div>
                    <p className="font-medium">{s.title}</p>
                    <p className="text-sm text-muted-foreground">
                      <TimeRange start={s.start} end={s.end} /> · {roomName.get(s.roomId)}
                    </p>
                  </div>
                  {current.includes(s) && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">LIVE</span>}
                </Link>
              ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Announcements</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {announcements.length === 0 && <p className="text-sm text-muted-foreground">Nothing yet.</p>}
            {announcements.slice(0, 5).map((a) => (
              <div key={a.id} className={a.level === "warning" ? "rounded-lg border-l-4 border-amber-500 bg-amber-500/10 p-3" : "rounded-lg bg-muted p-3"}>
                <p className="text-sm">{a.message}</p>
                <p className="mt-1 text-xs text-muted-foreground">{a.author}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
