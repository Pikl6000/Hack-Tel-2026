import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin, Video } from "lucide-react";
import { CapacityBar } from "@/components/capacity-bar";
import { DeletePhotoButton } from "@/components/delete-photo-button";
import { PhotoUpload } from "@/components/photo-upload";
import { RegisterButton } from "@/components/register-button";
import { AddToCalendarButton, CheckInButton, FeedbackForm } from "@/components/session-actions";
import { SessionClockRefresh } from "@/components/session-clock-refresh";
import { SessionQuestions } from "@/components/session-questions";
import { TimeRange } from "@/components/tz";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadEvent, loadPhotos } from "@/lib/event-context";

export default async function SessionPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { event, sessions, rooms, tracks, speakers, me, now, registrations } = await loadEvent(slug);
  const s = sessions.find((x) => x.id === id);
  if (!s) notFound();

  const room = rooms.find((r) => r.id === s.roomId);
  const track = tracks.find((t) => t.id === s.trackId);
  const people = speakers.filter((p) => s.speakerIds.includes(p.id));
  const status = registrations.find((r) => r.sessionId === s.id)?.status;
  const startsAt = Date.parse(s.start);
  const endsAt = Date.parse(s.end);
  const renderedAt = now.getTime();
  const started = renderedAt >= startsAt;
  const ended = renderedAt >= endsAt;
  const photos = (await loadPhotos(slug)).filter((p) => p.sessionId === s.id);
  const isOrganizer = me?.role === "organizer" && me.eventId === event.id;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <SessionClockRefresh startsAt={startsAt} endsAt={endsAt} renderedAt={renderedAt} />
      <Link href={`/e/${slug}/agenda`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Agenda
      </Link>

      <header className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="outline" className="capitalize">{s.type}</Badge>
          {track && (
            <Badge variant="secondary">
              <span className="size-2 rounded-full" style={{ background: track.color }} /> {track.name}
            </Badge>
          )}
          {s.plenary && <Badge>Everyone</Badge>}
          {started && !ended && <Badge variant="destructive">LIVE</Badge>}
        </div>
        <h1 className="text-3xl font-bold tracking-tight">{s.title}</h1>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
          <TimeRange start={s.start} end={s.end} className="font-medium text-foreground" />
          <span className="flex items-center gap-1"><MapPin className="size-4" /> {room?.name} · {room?.floor}</span>
          <span>{s.language}</span>
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        {!s.plenary && (
          <RegisterButton sessionId={s.id} status={status} loggedIn={!!me} slug={slug} full={s.stats.going >= s.stats.capacity} size="default" />
        )}
        <AddToCalendarButton sessionId={s.id} />
        {started && !ended && <CheckInButton sessionId={s.id} loggedIn={!!me && status !== "checked_in"} />}
        {s.teamsJoinUrl && (
          <a href={s.teamsJoinUrl} className={buttonVariants({ variant: "outline" })}>
            <Video /> Join on Teams
          </a>
        )}
      </div>

      {!s.plenary && <CapacityBar stats={s.stats} className="max-w-sm" />}

      {s.description && <p className="text-lg leading-relaxed">{s.description}</p>}

      {people.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Speakers</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {people.map((p) => (
              <div key={p.id} className="flex gap-3 rounded-xl border p-4">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">
                  {p.name.split(" ").map((n) => n[0]).join("")}
                </div>
                <div>
                  <p className="font-medium">{p.name}</p>
                  <p className="text-sm text-muted-foreground">{p.title}, {p.company} · {p.country}</p>
                  <p className="mt-1 text-sm">{p.bio}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {started && !ended && (
        <SessionQuestions
          key={`${s.id}:${me?.id ?? ""}`}
          sessionId={s.id}
          slug={slug}
          loggedIn={!!me}
          isOrganizer={isOrganizer}
        />
      )}

      {ended && (
        <Card>
          <CardHeader>
            <CardTitle>How was it?</CardTitle>
          </CardHeader>
          <CardContent>{me ? <FeedbackForm sessionId={s.id} /> : <p className="text-sm text-muted-foreground">Sign in to leave feedback.</p>}</CardContent>
        </Card>
      )}

      {((isOrganizer && started) || photos.length > 0) && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Photos from this session</h2>
          {isOrganizer && started && <PhotoUpload slug={slug} sessionId={s.id} />}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {photos.map((p) => (
              <div key={p.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={p.caption ?? `Photo by ${p.uploaderName}`} className="aspect-square w-full rounded-lg object-cover" loading="lazy" />
                {isOrganizer && <DeletePhotoButton photoId={p.id} className="absolute top-1.5 right-1.5" />}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
