import type { CSSProperties } from "react";
import Link from "next/link";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Check, MapPin, Video } from "lucide-react";
import { CapacityBar } from "@/components/capacity-bar";
import { MaterialList, MaterialUpload } from "@/components/materials/material-list";
import { PhotoUpload } from "@/components/photo-upload";
import { SessionPhotos } from "@/components/session/session-photos";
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
import { loadAdmin } from "@/lib/admin-context";
import { loadEvent, loadMaterials, loadPhotos } from "@/lib/event-context";
import styles from "@/components/session/session-page.module.css";
import { getT } from "@/lib/i18n/server";
import { floorName, type MessageKey } from "@/lib/i18n";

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
  const [photos, materials] = await Promise.all([
    loadPhotos(slug).then((all) => all.filter((p) => p.sessionId === s.id)),
    loadMaterials(slug).then((all) => all.filter((m) => m.sessionId === s.id)),
  ]);
  const isOrganizer = me?.role === "organizer" && me.eventId === event.id;
  // Platform admins may add and delete session photos too (#141).
  const canManagePhotos = isOrganizer || (await loadAdmin()) !== null;
  const tr = await getT();
  const { t } = tr;
  const parallel = sessions.filter((other) => other.id !== s.id && other.start === s.start && other.type !== "break");

  return (
    <>
      <SessionClockRefresh startsAt={startsAt} endsAt={endsAt} renderedAt={renderedAt} />
      <section className={`tf-hero ${styles.hero}`} data-track={trackKey(s.trackId)}>
        <HeroArt size={560} style={{ "--accent": "var(--track)", "--accent-text": "var(--track-text)", opacity: 0.45 } as CSSProperties} />
        <div className="tf-container">
          <div className={styles.heroBody}>
            <Link href={`/e/${slug}/agenda`} className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-tf-text-2 hover:underline">
              <ArrowLeft className="size-[18px]" aria-hidden /> {t("session.back")}
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              {live && <LivePill size="md" />}
              {ended && <span className="tf-badge tf-badge--pill">{t("session.ended", { time: "" }).trim()} <Time iso={s.end} /></span>}
              <TypeBadge type={s.type} />
              {track && <TrackBadge trackId={track.id} name={track.name} />}
              {s.plenary && <span className="tf-badge">{t("card.everyone")}</span>}
              {s.teamsJoinUrl && <span className="tf-badge tf-badge--outline">{t("session.hybrid")}</span>}
            </div>
            <h1 className={styles.title}>{s.title}</h1>
            <dl className={styles.meta}>
              <div><dt>{t("session.time")}</dt><dd><SessionTime start={s.start} end={s.end} /></dd></div>
              <div>
                <dt>{t("session.room")}</dt>
                <dd className="flex items-center gap-1.5"><MapPin className="size-4" aria-hidden />{room?.name ?? t("home.theVenue")}</dd>
                {floorName(tr, room?.floor) && <dd><span className="text-xs font-normal text-tf-text-2">{floorName(tr, room?.floor)}</span></dd>}
              </div>
              <div><dt>{t("session.language")}</dt><dd>{["EN", "SK", "DE"].includes(s.language) ? t(`session.lang.${s.language}` as MessageKey) : s.language}</dd></div>
              {!s.plenary && !ended && <div><dt>{t("session.seats")}</dt><dd><CapacityBar stats={s.stats} /></dd></div>}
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
              {s.description && <section className={styles.section}><h2>{t("session.about")}</h2><p className="whitespace-pre-line text-[15px] leading-relaxed text-tf-text-2 min-[900px]:text-[17px]">{s.description}</p></section>}
              {people.length > 0 && (
                <section className={styles.section}>
                  <h2>{t("session.speakers")}</h2>
                  <div className="grid gap-3">
                    {people.map((p) => {
                      const speakerMeta = [p.title, p.company, p.country].filter(Boolean).join(" · ");
                      return (
                        <article key={p.id} className={`tf-card ${styles.speaker}`} data-track={trackKey(s.trackId)}>
                          <span className={styles.avatar} aria-hidden>
                            {p.photoUrl ? <Image src={p.photoUrl} alt="" width={56} height={56} unoptimized className="size-full object-cover" /> : initials(p.name)}
                          </span>
                          <div className="min-w-0 space-y-1">
                            <h3 className="font-bold">{p.name}</h3>
                            {speakerMeta && <p className="text-sm text-tf-text-2">{speakerMeta}</p>}
                            {p.bio && <p className="text-sm leading-relaxed text-tf-text-3">{p.bio}</p>}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}
              {(s.slidesUrl || materials.length > 0 || isOrganizer) && (
                <section className={styles.section}>
                  <h2>{t("session.materials")}</h2>
                  <div className="space-y-3">
                    {s.slidesUrl && <SlidesCard url={s.slidesUrl} sessionId={s.id} slug={slug} loggedIn={!!me} />}
                    {materials.length > 0 && <MaterialList materials={materials} isOrganizer={isOrganizer} />}
                    {isOrganizer && <MaterialUpload slug={slug} sessionId={s.id} />}
                  </div>
                </section>
              )}
              {live && <SessionQuestions key={`${s.id}:${me?.id ?? ""}`} sessionId={s.id} slug={slug} loggedIn={!!me} isOrganizer={isOrganizer} />}
              {ended && (
                <section id="feedback" className={`tf-card scroll-mt-24 ${styles.section}`}>
                  <div className="space-y-1"><h2>{t("session.howWasIt")}</h2><p className="text-sm text-tf-text-3">{t("session.howWasItText")}</p></div>
                  {me ? <FeedbackForm sessionId={s.id} /> : <p className="text-sm text-tf-text-2"><Link className="tf-link" href={`/e/${slug}/login?next=${encodeURIComponent(`/e/${slug}/sessions/${s.id}#feedback`)}`}>{t("common.signIn")}</Link> {t("session.signInFeedback")}</p>}
                </section>
              )}
              {((canManagePhotos && started) || photos.length > 0) && (
                <section className={styles.section}>
                  <div className="flex flex-wrap items-center justify-between gap-2"><h2>{t("session.photos")}</h2><Link href={`/e/${slug}/gallery?album=${encodeURIComponent(s.id)}`} className="tf-link text-sm">{t("session.allPhotos")}</Link></div>
                  {canManagePhotos && started && <PhotoUpload slug={slug} sessionId={s.id} />}
                  <SessionPhotos photos={photos} sessionTitle={s.title} isOrganizer={canManagePhotos} />
                </section>
              )}
            </div>

            <aside className={`tf-split__side ${styles.side}`} aria-label={t("session.actions")}>
              <div className={styles.panel}>
                <p className={live ? "text-sm font-bold text-tf-accent-text" : "text-sm font-semibold text-tf-text-2"}>
                  {live ? <>{t("session.liveEnds", { time: "" }).trim()} <Time iso={s.end} /></> : ended ? <>{t("session.endedAt", { time: "" }).trim()} <Time iso={s.end} /></> : <>{t("session.startsAt", { time: "" }).trim()} <Time iso={s.start} /></>}
                </p>
                {/* After the end only show the attendee's own status; "Add to my agenda" makes no sense then. */}
                {!s.plenary && (!ended || status) && <div className={ended ? styles.endedRegister : undefined}><RegisterButton sessionId={s.id} status={status} loggedIn={!!me} slug={slug} full={s.stats.going >= s.stats.capacity} size="lg" /></div>}
                {s.plenary && <p className="flex items-center gap-2 text-sm text-tf-text-2"><Check className="size-4" aria-hidden />{t("common.everyone")}</p>}
                {!s.plenary && !ended && <CapacityBar stats={s.stats} />}
                {/* Once checked in, RegisterButton already says "Checked in"; plenary sessions keep showing the checked-in state. */}
                {((s.plenary && (live || status === "checked_in")) || (!s.plenary && live && status !== "checked_in")) && <CheckInButton sessionId={s.id} loggedIn={!!me} checkedIn={status === "checked_in"} primary={(!!status && status !== "waitlist") || s.plenary} />}
                {ended && <a href="#feedback" className="tf-btn tf-btn--secondary">{t("session.rate")}</a>}
                {ended && <SlidesButton url={s.slidesUrl} />}
                <AddToCalendarButton sessionId={s.id} />
                {s.teamsJoinUrl && <><a href={s.teamsJoinUrl} className="tf-btn tf-btn--secondary"><Video aria-hidden />{t("session.joinTeams")}</a><span className="tf-badge tf-badge--teams self-start">{t("session.teamsBadge")}</span></>}
                {parallel.length > 0 && <div className="mt-2 space-y-2 border-t border-tf-line pt-4"><h2 className="tf-overline">{t("session.alsoInSlot")}</h2>{parallel.map((other) => <Link key={other.id} href={`/e/${slug}/sessions/${other.id}`} className="flex min-h-11 items-center gap-2 text-sm hover:underline"><span className="tf-dot" data-track={trackKey(other.trackId)} aria-hidden /><span>{other.title} · {rooms.find((r) => r.id === other.roomId)?.name}</span></Link>)}</div>}
              </div>
            </aside>
          </div>
        </div>
      </div>
    </>
  );
}
