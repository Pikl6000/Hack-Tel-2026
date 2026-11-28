import type { CSSProperties } from "react";
import Link from "next/link";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Check, MapPin, Video } from "lucide-react";
import { CapacityBar } from "@/components/capacity-bar";
import { DeletePhotoButton } from "@/components/delete-photo-button";
import { PhotoUpload } from "@/components/photo-upload";
import { RegisterButton } from "@/components/register-button";
import { AddToCalendarButton, CheckInButton, DoorCheckInBanner, FeedbackForm } from "@/components/session-actions";
import { SessionClockRefresh } from "@/components/session-clock-refresh";
import { SessionTime } from "@/components/session/session-time";
import { SessionQuestions } from "@/components/session-questions";
import { SlidesButton, SlidesCard } from "@/components/session/session-materials";
import { LivePill, TrackBadge, TypeBadge } from "@/components/tf/badges";
import { HeroArt } from "@/components/tf/hero-art";
import { initials, trackKey } from "@/components/tf/track";
import { Time } from "@/components/tz";
import { loadEvent, loadPhotos } from "@/lib/event-context";
import styles from "@/components/session/session-page.module.css";

export default async function SessionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ checkin?: string | string[] }>;
}) {
  const { slug, id } = await params;
  const [{ checkin }, { event, sessions, rooms, tracks, speakers, me, now, registrations }] = await Promise.all([
    searchParams,
    loadEvent(slug),
  ]);
  const s = sessions.find((x) => x.id === id);
  if (!s) notFound();

  const wantCheckIn = checkin === "1";
  if (wantCheckIn && !me) {
    redirect(`/e/${slug}/login?next=${encodeURIComponent(`/e/${slug}/sessions/${id}?checkin=1`)}`);
  }

  const room = rooms.find((r) => r.id === s.roomId);
  const track = tracks.find((t) => t.id === s.trackId);
  const people = speakers.filter((p) => s.speakerIds.includes(p.id));
  const status = registrations.find((r) => r.sessionId === s.id)?.status;
  const startsAt = Date.parse(s.start);
  const endsAt = Date.parse(s.end);
  const renderedAt = now.getTime();
  const started = renderedAt >= startsAt;
  const ended = renderedAt >= endsAt;
  const live = started && !ended;
  const photos = (await loadPhotos(slug)).filter((p) => p.sessionId === s.id);
  const isOrganizer = me?.role === "organizer" && me.eventId === event.id;
  const parallel = sessions.filter((other) => other.id !== s.id && other.start === s.start && other.type !== "break");

  return (
    <>
      <SessionClockRefresh startsAt={startsAt} endsAt={endsAt} renderedAt={renderedAt} />
      <section className={`tf-hero ${styles.hero}`} data-theme="dark" data-track={trackKey(s.trackId)}>
        <HeroArt size={560} style={{ "--accent": "var(--track)", "--accent-text": "var(--track-text)", opacity: 0.45 } as CSSProperties} />
        <div className="tf-container">
          <div className={styles.heroBody}>
            <Link href={`/e/${slug}/agenda`} className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-tf-text-2 hover:underline">
              <ArrowLeft className="size-[18px]" aria-hidden /> Agenda
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              {live && <LivePill size="md" />}
              {ended && <span className="tf-badge tf-badge--pill">Ended <Time iso={s.end} /></span>}
              <TypeBadge type={s.type} />
              {track && <TrackBadge trackId={track.id} name={track.name} />}
              {s.plenary && <span className="tf-badge">Everyone</span>}
              {s.teamsJoinUrl && <span className="tf-badge tf-badge--outline">Hybrid · on Teams</span>}
            </div>
            <h1 className={styles.title}>{s.title}</h1>
            <dl className={styles.meta}>
              <div><dt>Time</dt><dd><SessionTime start={s.start} end={s.end} /></dd></div>
              <div><dt>Room</dt><dd className="flex items-center gap-1.5"><MapPin className="size-4" aria-hidden />{room?.name ?? "[ROOM]"}</dd><dd><span className="text-xs font-normal text-tf-text-2">{room?.floor ?? "[FLOOR]"}</span></dd></div>
              <div><dt>Language</dt><dd>{({ EN: "English", SK: "Slovak", DE: "German" } as Record<string, string>)[s.language] ?? s.language}</dd></div>
              {!s.plenary && !ended && <div><dt>Seats</dt><dd><CapacityBar stats={s.stats} /></dd></div>}
            </dl>
          </div>
        </div>
      </section>

      <div className={styles.content}>
        <div className="tf-container">
          {me && (
            <DoorCheckInBanner sessionId={s.id} slug={slug} initialStatus={status} autoCheckIn={wantCheckIn} />
          )}
          <div className={`tf-split ${styles.layout}`}>
            <div className={`tf-split__main ${styles.main}`}>
              {s.description && <section className={styles.section}><h2>About this session</h2><p className="whitespace-pre-line text-[15px] leading-relaxed text-tf-text-2 min-[900px]:text-[17px]">{s.description}</p></section>}
              {people.length > 0 && (
                <section className={styles.section}>
                  <h2>Speakers</h2>
                  <div className="grid gap-3">
                    {people.map((p) => (
                      <article key={p.id} className={`tf-card ${styles.speaker}`} data-track={trackKey(s.trackId)}>
                        <span className={styles.avatar} aria-hidden>
                          {p.photoUrl ? <Image src={p.photoUrl} alt="" width={56} height={56} unoptimized className="size-full object-cover" /> : initials(p.name)}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <h3 className="font-bold">{p.name}</h3>
                          <p className="text-sm text-tf-text-2">{p.title} · {p.company} · {p.country}</p>
                          {p.bio && <p className="text-sm leading-relaxed text-tf-text-3">{p.bio}</p>}
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}
              {s.slidesUrl && (
                <section className={styles.section}>
                  <h2>Materials</h2>
                  <SlidesCard url={s.slidesUrl} />
                </section>
              )}
              {live && <SessionQuestions key={`${s.id}:${me?.id ?? ""}`} sessionId={s.id} slug={slug} loggedIn={!!me} isOrganizer={isOrganizer} />}
              {ended && (
                <section id="feedback" className={`tf-card scroll-mt-24 ${styles.section}`}>
                  <div className="space-y-1"><h2>How was it?</h2><p className="text-sm text-tf-text-3">Share a rating and what you took away.</p></div>
                  {me ? <FeedbackForm sessionId={s.id} /> : <p className="text-sm text-tf-text-2"><Link className="tf-link" href={`/e/${slug}/login?next=${encodeURIComponent(`/e/${slug}/sessions/${s.id}#feedback`)}`}>Sign in</Link> to leave feedback.</p>}
                </section>
              )}
              {((isOrganizer && started) || photos.length > 0) && (
                <section className={styles.section}>
                  <div className="flex flex-wrap items-center justify-between gap-2"><h2>Photos from this session</h2><Link href={`/e/${slug}/gallery`} className="tf-link text-sm">All photos →</Link></div>
                  {isOrganizer && started && <PhotoUpload slug={slug} sessionId={s.id} />}
                  <div className={styles.photos}>
                    {photos.map((p) => (
                      <figure key={p.id} className={styles.photo}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.url} alt={p.caption ?? `Photo by ${p.uploaderName}`} loading="lazy" />
                        <figcaption>{p.caption && <p className="font-semibold">{p.caption}</p>}<p>By {p.uploaderName}</p></figcaption>
                        {isOrganizer && <DeletePhotoButton photoId={p.id} className="absolute top-1.5 right-1.5" />}
                      </figure>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <aside className={`tf-split__side ${styles.side}`} aria-label="Session actions">
              <div className={styles.panel}>
                <p className={live ? "text-sm font-bold text-tf-accent-text" : "text-sm font-semibold text-tf-text-2"}>
                  {live ? <>Live now · ends <Time iso={s.end} /></> : ended ? <>Session ended at <Time iso={s.end} /></> : <>Starts at <Time iso={s.start} /></>}
                </p>
                {/* After the end only show the attendee's own status; "Add to my agenda" makes no sense then. */}
                {!s.plenary && (!ended || status) && <div className={ended ? styles.endedRegister : undefined}><RegisterButton sessionId={s.id} status={status} loggedIn={!!me} slug={slug} full={s.stats.going >= s.stats.capacity} size="lg" /></div>}
                {s.plenary && <p className="flex items-center gap-2 text-sm text-tf-text-2"><Check className="size-4" aria-hidden />Open to everyone · no registration needed</p>}
                {!s.plenary && !ended && <CapacityBar stats={s.stats} />}
                {/* Once checked in, RegisterButton already says "Checked in"; plenary sessions keep showing the checked-in state. */}
                {((s.plenary && (live || status === "checked_in")) || (!s.plenary && live && status !== "checked_in")) && <CheckInButton sessionId={s.id} loggedIn={!!me} checkedIn={status === "checked_in"} primary={(!!status && status !== "waitlist") || s.plenary} />}
                {ended && <a href="#feedback" className="tf-btn tf-btn--secondary">Rate this session</a>}
                {ended && <SlidesButton url={s.slidesUrl} />}
                <AddToCalendarButton sessionId={s.id} />
                {s.teamsJoinUrl && <><a href={s.teamsJoinUrl} className="tf-btn tf-btn--secondary"><Video aria-hidden />Join on Teams</a><span className="tf-badge tf-badge--teams self-start">Online attendance · Microsoft Teams</span></>}
                {parallel.length > 0 && <div className="mt-2 space-y-2 border-t border-tf-line pt-4"><h2 className="tf-overline">Also in this slot</h2>{parallel.map((other) => <Link key={other.id} href={`/e/${slug}/sessions/${other.id}`} className="flex min-h-11 items-center gap-2 text-sm hover:underline"><span className="tf-dot" data-track={trackKey(other.trackId)} aria-hidden /><span>{other.title} · {rooms.find((r) => r.id === other.roomId)?.name}</span></Link>)}</div>}
              </div>
            </aside>
          </div>
        </div>
      </div>
    </>
  );
}
