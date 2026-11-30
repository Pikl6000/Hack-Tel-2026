import Link from "next/link";
import { AlertTriangle, ArrowRight, ChevronRight, FileText, Info, Megaphone, Pin, Ticket, Users } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { DemoClock } from "@/components/demo-clock";
import { LivePill } from "@/components/tf/badges";
import { EmptyState } from "@/components/tf/empty-state";
import { HeroArt } from "@/components/tf/hero-art";
import { trackKey } from "@/components/tf/track";
import { Time, TimeRange, TzToggle } from "@/components/tz";
import { cn } from "@/lib/utils";
import { getT } from "@/lib/i18n/server";
import { floorName, type Translator } from "@/lib/i18n";
import { loadAnnouncements, loadEventAccess, loadMaterials } from "@/lib/event-context";
import { eventPhase, formatDate, formatIn, formatTime, getNowNext, minutesBetween } from "@hacktel/shared";
import type { Announcement, SessionWithStats } from "@hacktel/shared";

type Row = { s: SessionWithStats; live?: boolean; when?: string; sub: string };

export default async function EventHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, rooms, tracks, me, now, registrations, clockOverridden, isOrganizer } = await loadEventAccess(slug);
  const [announcements, materials] = await Promise.all([loadAnnouncements(slug), loadMaterials(slug)]);
  const tr = await getT();
  const { t, tn, locale } = tr;
  const phase = eventPhase(event, now);
  const base = `/e/${slug}`;
  const { current, next } = getNowNext(sessions, now);

  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const trackById = new Map(tracks.map((t) => [t.id, t]));
  const statusById = new Map(registrations.map((r) => [r.sessionId, r.status]));
  const where = (s: SessionWithStats) => {
    const r = roomById.get(s.roomId);
    return r ? [r.name, floorName(tr, r.floor)].filter(Boolean).join(" · ") : "";
  };
  // A waitlist spot is not a seat: it is not "in my agenda", not my next session and not something to rate.
  const isMine = (s: SessionWithStats) => {
    const status = statusById.get(s.id);
    return status !== undefined && status !== "waitlist";
  };
  const sorted = [...sessions].sort((a, b) => a.start.localeCompare(b.start));
  const talks = sorted.filter((s) => s.type !== "break");
  const myUpcoming = sorted.filter((s) => (isMine(s) || (s.plenary && s.type !== "break")) && Date.parse(s.end) > now.getTime());
  const myNext = myUpcoming.find((s) => Date.parse(s.start) > now.getTime());
  const daysTo = Math.ceil(minutesBetween(now, new Date(event.start)) / 1440);

  // ---------- hero copy per phase ----------
  const hero =
    phase === "before"
      ? {
          eyebrow: `${formatDate(event.start, event.timezone, locale)} · ${event.venue.name}`,
          title: daysTo > 1 ? tn("home.inDays", daysTo) : daysTo === 1 ? t("home.tomorrow") : t("home.today"),
          sub: event.description || event.tagline,
          cta: { label: t("home.buildAgenda"), href: `${base}/agenda` },
          cta2: { label: t("home.practicalInfo"), href: `${base}/info` },
        }
      : phase === "during"
        ? {
            eyebrow: `${formatDate(now.toISOString(), event.timezone, locale)} · ${formatTime(now.toISOString(), event.timezone)}`,
            title: t("home.happeningNow"),
            sub: [
              current.length > 0 ? tn("home.liveCount", current.length) : t("home.shortBreak"),
              myNext
                ? t(me ? "home.yourNext" : "home.nextUp", { time: formatTime(myNext.start, event.timezone), room: roomById.get(myNext.roomId)?.name ?? t("home.theVenue") })
                : "",
            ]
              .filter(Boolean)
              .join(" "),
            cta: { label: t("home.whatsOn"), href: `${base}/now` },
            cta2: me ? { label: t("home.openMyDay"), href: `${base}/my` } : { label: t("home.fullAgenda"), href: `${base}/agenda` },
          }
        : {
            eyebrow: `${event.name} · ${formatDate(event.start, event.timezone, locale)}`,
            title: t("home.thanks"),
            sub: t("home.thanksSub"),
            cta: { label: t("home.seePhotos"), href: `${base}/gallery` },
            cta2: me ? { label: t("home.rateMine"), href: `${base}/my` } : { label: t("home.fullAgenda"), href: `${base}/agenda` },
          };

  // ---------- main list per phase ----------
  const list: { title: string; link: string; href: string; rows: Row[] } =
    phase === "during"
      ? {
          title: t("home.nowNext"),
          link: t("home.allRooms"),
          href: `${base}/now`,
          rows: [
            ...current.filter((s) => s.type !== "break").map((s) => ({ s, live: true, sub: liveSub(tr, s, where(s), statusById.get(s.id)) })),
            ...next.map((s) => ({
              s,
              when: t("home.inTime", { time: formatIn(minutesBetween(now, new Date(s.start)), locale) }),
              sub: where(s),
            })),
          ].slice(0, 6),
        }
      : phase === "before"
        ? {
            title: t("home.firstUp", { date: formatDate(event.start, event.timezone, locale).replace(/\s\d{4}$/, "") }),
            link: t("home.fullAgenda"),
            href: `${base}/agenda`,
            rows: sorted.slice(0, 5).map((s) => ({ s, sub: [where(s), s.trackId && trackById.get(s.trackId)?.name].filter(Boolean).join(" · ") })),
          }
        : {
            title: me ? t("home.rateYours") : t("home.revisit"),
            link: me ? t("home.myDay") : t("home.fullAgenda"),
            href: me ? `${base}/my` : `${base}/agenda`,
            rows: (me && talks.some(isMine) ? talks.filter(isMine) : talks.filter((s) => !s.plenary).slice(-5)).map((s) => ({
              s,
              sub: `${where(s)} · ${me ? t("home.tapToRate") : t("home.seeSession")}`,
            })),
          };

  // ---------- desktop hero side card ----------
  const side = me
    ? {
        kicker: t("home.myDay"),
        title: myUpcoming.length ? tn("home.ahead", myUpcoming.length) : t("home.emptyAgenda"),
        rows: myUpcoming.slice(0, 4),
        cta: { label: t("home.openMyDay"), href: `${base}/my` },
      }
    : {
        kicker: t("home.programme"),
        title: t("home.programmeSummary", { sessions: tn("home.sessions", talks.length), tracks: tn("home.tracks", tracks.length) }),
        rows: talks.filter((s) => Date.parse(s.end) > now.getTime()).slice(0, 4),
        cta: { label: t("home.signInToPlan"), href: `${base}/login` },
      };

  return (
    <>
      {/* Data changes arrive instantly over SSE (LiveUpdates in the layout); this only
          advances "now" / "starts in 5 min" for a page nobody is writing to. */}
      <AutoRefresh seconds={60} />

      {/* HERO */}
      <section className="tf-hero">
        <HeroArt size={380} className="min-[900px]:hidden" />
        <HeroArt size={760} className="hidden min-[900px]:block" style={{ right: -140, top: -170 }} />
        <div className="tf-container relative flex flex-wrap items-center gap-12 pt-7 pb-8 min-[900px]:pt-[72px] min-[900px]:pb-20">
          <div className="tf-hero__body min-w-0 flex-[999_1_520px]">
            <div className="tf-hero__eyebrow min-h-7 min-[900px]:text-[15px]">
              {phase === "during" && <LivePill size="md" />}
              <span className="tf-num">{hero.eyebrow}</span>
            </div>
            <h1 className="tf-hero__title max-w-[640px]">{hero.title}</h1>
            <p className="tf-hero__sub">{hero.sub}</p>
            {phase === "before" && (
              <ul className="flex flex-wrap gap-2" aria-label={t("home.atAGlance")}>
                {[tn("home.rooms", rooms.length), tn("home.tracks", tracks.length), tn("home.sessions", talks.length)].map((label) => (
                  <li key={label} className="rounded-full border border-tf-line-strong px-3 py-1.5 text-[13px] font-semibold text-tf-text-2">
                    {label}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex flex-col gap-2.5 min-[900px]:flex-row min-[900px]:flex-wrap min-[900px]:gap-3">
              <Link href={hero.cta.href} className="tf-btn tf-btn--primary tf-btn--lg min-[900px]:min-h-14 min-[900px]:px-7 min-[900px]:text-[17px]">
                {hero.cta.label} <ArrowRight aria-hidden />
              </Link>
              <Link href={hero.cta2.href} className="tf-btn tf-btn--ghost min-h-12 min-[900px]:min-h-14 min-[900px]:px-6">
                {hero.cta2.label}
              </Link>
            </div>
          </div>

          <aside
            className="hidden min-w-0 max-w-[420px] flex-[1_1_340px] flex-col gap-3.5 rounded-[24px] border border-tf-line-strong bg-tf-surface/90 p-6 min-[900px]:flex"
            aria-label={side.kicker}
          >
            <span className="text-xs font-extrabold tracking-[0.08em] text-tf-accent-text uppercase">{side.kicker}</span>
            <strong className="text-[22px] leading-7 font-extrabold">{side.title}</strong>
            {side.rows.map((s) => (
              <Link
                key={s.id}
                href={`${base}/sessions/${s.id}`}
                className="flex gap-3.5 border-t border-tf-line pt-3 hover:text-tf-accent-text"
              >
                <Time iso={s.start} className="w-[52px] shrink-0 text-sm font-bold text-tf-accent-text" />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[15px] font-semibold">{s.title}</span>
                  <span className="text-[13px] text-tf-text-3">{where(s)}</span>
                </span>
              </Link>
            ))}
            <Link href={side.cta.href} className="tf-btn tf-btn--inverse mt-1 min-h-12">
              {side.cta.label}
            </Link>
          </aside>
        </div>
      </section>

      {/* CONTENT */}
      <div className="tf-container py-6 min-[900px]:pt-10 min-[900px]:pb-16">
        <div className="tf-split gap-6 min-[900px]:gap-8">
          <section className="tf-split__main flex flex-col gap-3 min-[900px]:gap-3.5" aria-labelledby="list-title">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="list-title" className="text-[22px] leading-7 font-bold min-[900px]:text-[28px] min-[900px]:leading-[34px] min-[900px]:font-extrabold min-[900px]:tracking-[-0.02em]">
                {list.title}
              </h2>
              <Link href={list.href} className="tf-link text-sm min-[900px]:text-[15px]">
                {list.link} →
              </Link>
            </div>
            {list.rows.length === 0 ? (
              <EmptyState icon={<Megaphone />} title={t("home.nothingScheduled")}>
                {t("home.nothingScheduledText")}
              </EmptyState>
            ) : (
              <ul className="overflow-hidden rounded-[16px] border border-tf-line bg-tf-surface">
                {list.rows.map((r, i) => (
                  <li key={r.s.id} className={cn(i > 0 && "border-t border-tf-line")}>
                    <SessionRow
                      href={`${base}/sessions/${r.s.id}`}
                      row={r}
                      mine={isMine(r.s)}
                      track={trackKey(r.s.trackId)}
                      mineLabel={t("common.inMyAgenda")}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside className="tf-split__side flex flex-col gap-3 min-[900px]:gap-3.5" aria-labelledby="news-title">
            <h2 id="news-title" className="flex min-h-11 items-center text-[22px] leading-7 font-bold min-[900px]:text-[28px] min-[900px]:leading-[34px] min-[900px]:font-extrabold min-[900px]:tracking-[-0.02em]">
              {t("home.announcements")}
            </h2>
            {announcements.length === 0 ? (
              <p className="tf-card text-sm text-tf-text-2">{t("home.noAnnouncements")}</p>
            ) : (
              announcements.slice(0, 4).map((a) => <AnnouncementCard key={a.id} a={a} tz={event.timezone} now={now} tr={tr} />)
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <QuickLink href={`${base}/info`} icon={<Info />} title={t("home.practicalInfo")} sub={t("home.infoSub")} />
              {materials.length > 0 && (
                <QuickLink
                  href={`${base}/materials`}
                  icon={<FileText />}
                  title={t("materials.title")}
                  sub={t("materials.quickSub", { count: materials.length })}
                />
              )}
              {me ? (
                <QuickLink href={`${base}/my`} icon={<Ticket />} title={t("home.myTicket")} sub={t("home.ticketSub")} />
              ) : (
                <QuickLink href={`${base}/speakers`} icon={<Users />} title={t("home.speakers")} sub={t("home.speakersSub")} />
              )}
            </div>
          </aside>
        </div>

        <div className="mt-10 flex flex-col items-start gap-3 border-t border-tf-line pt-6 min-[900px]:flex-row min-[900px]:flex-wrap min-[900px]:items-center min-[900px]:justify-between">
          <TzToggle at={event.start} />
          <DemoClock day={new Intl.DateTimeFormat("en-CA", { timeZone: event.timezone }).format(new Date(event.start))} current={now.toISOString()} overridden={clockOverridden} timeZone={event.timezone} canReset={isOrganizer} />
        </div>
      </div>
    </>
  );
}

function liveSub({ t }: Translator, s: SessionWithStats, where: string, status?: string) {
  if (s.plenary) return where;
  if (status === "waitlist") return `${where} · ${t("home.onWaitlist")}`;
  if (s.stats.going >= s.stats.capacity) return `${where} · ${t("home.full")}`;
  return `${where} · ${t("cap.seats", { going: s.stats.going, capacity: s.stats.capacity })}`;
}

function SessionRow({ href, row, mine, track, mineLabel }: { href: string; row: Row; mine: boolean; track: string; mineLabel: string }) {
  const { s, live, when, sub } = row;
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-11 gap-3 px-4 py-3.5 hover:bg-tf-surface-2 min-[900px]:items-center min-[900px]:gap-4 min-[900px]:px-5 min-[900px]:py-4",
        mine && "bg-tf-accent-subtle/50 shadow-[inset_3px_0_0_var(--accent)]",
      )}
    >
      <span className="flex w-[74px] shrink-0 flex-col gap-1 pt-0.5 min-[900px]:w-[120px] min-[900px]:flex-row min-[900px]:items-center min-[900px]:gap-2 min-[900px]:pt-0">
        {live && <LivePill />}
        <span className="text-xs font-semibold text-tf-text-3 tabular-nums min-[900px]:text-sm">
          {when ?? (live ? <TimeRange start={s.start} end={s.end} /> : <Time iso={s.start} />)}
        </span>
      </span>
      <span aria-hidden className="tf-dot mt-1.5 hidden min-[900px]:mt-0 min-[900px]:inline-block" data-track={track} />
      <span className="flex min-w-0 flex-1 flex-col gap-1 min-[900px]:gap-0.5">
        <span className="text-[15px] leading-5 font-semibold text-tf-text min-[900px]:text-[17px] min-[900px]:leading-[23px] min-[900px]:font-bold">
          {s.title}
        </span>
        <span className="flex items-center gap-1.5 text-[13px] leading-[18px] text-tf-text-3 min-[900px]:text-sm min-[900px]:text-tf-text-2">
          <span aria-hidden className="tf-dot min-[900px]:hidden" data-track={track} />
          {sub}
        </span>
        {mine && <span className="tf-badge tf-badge--mine tf-badge--pill mt-0.5 self-start min-[900px]:hidden">{mineLabel}</span>}
      </span>
      {mine && <span className="tf-badge tf-badge--mine tf-badge--pill hidden min-[900px]:inline-flex">{mineLabel}</span>}
      <ChevronRight aria-hidden className="mt-0.5 size-5 shrink-0 self-start text-tf-text-3 min-[900px]:self-center" />
    </Link>
  );
}

function AnnouncementCard({ a, tz, now, tr }: { a: Announcement; tz: string; now: Date; tr: Translator }) {
  const important = a.level === "warning";
  const sameDay = formatDate(a.createdAt, tz) === formatDate(now.toISOString(), tz);
  return (
    <article className={cn("tf-ann", important && "tf-ann--important")}>
      <span className="tf-ann__icon" aria-hidden>
        {important ? <AlertTriangle /> : <Info />}
      </span>
      <div className="tf-ann__body">
        <div className="tf-ann__head">
          <span className="flex items-center gap-1.5">
            {important ? tr.t("home.important") : tr.t("home.info")}
            {a.pinned && (
              <span className="tf-badge tf-badge--mine tf-badge--pill" title={tr.t("home.pinned")}>
                <Pin className="size-3" aria-hidden /> {tr.t("home.pinned")}
              </span>
            )}
          </span>
          <time dateTime={a.createdAt} className="tf-num">
            {sameDay ? formatTime(a.createdAt, tz) : formatDate(a.createdAt, tz, tr.locale)}
          </time>
        </div>
        <p className="tf-ann__title">{a.message}</p>
        <p className="tf-ann__text">{a.author}</p>
      </div>
    </article>
  );
}

function QuickLink({ href, icon, title, sub }: { href: string; icon: React.ReactNode; title: string; sub: string }) {
  return (
    <Link href={href} className="tf-card flex flex-col gap-1 hover:border-tf-line-strong [&_svg]:mb-1 [&_svg]:size-5 [&_svg]:text-tf-text-2">
      {icon}
      <strong className="text-[15px]">{title}</strong>
      <span className="text-[13px] text-tf-text-3">{sub}</span>
    </Link>
  );
}
