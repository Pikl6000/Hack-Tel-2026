import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { CalendarPlus, CalendarSync, Download } from "lucide-react";
import { EmptyState } from "@/components/tf/empty-state";
import { HeroArt } from "@/components/tf/hero-art";
import { initials, trackKey } from "@/components/tf/track";
import { Time, TzToggle } from "@/components/tz";
import { cn } from "@/lib/utils";
import { loadEvent } from "@/lib/event-context";
import { formatDate, formatTicketCode } from "@hacktel/shared";
import { getT } from "@/lib/i18n/server";
import { floorName } from "@/lib/i18n";
import type { SessionWithStats } from "@hacktel/shared";

const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) => a.start < b.end && b.start < a.end;

type Badge = { key: string; label: React.ReactNode; className: string };

export default async function MyDayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, rooms, speakers, me, now, registrations } = await loadEvent(slug);
  if (!me) redirect(`/e/${slug}/login?next=/e/${slug}/my`);

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  const feedPath = me.calendarPath;
  const webcal = `webcal://${host}${feedPath}`;
  const httpsFeed = `${proto}://${host}${feedPath}`;

  const qr = await QRCode.toString(formatTicketCode(event.slug, me.id), { type: "svg", margin: 0, width: 184, color: { dark: "#0a0a0f", light: "#ffffff" } });
  const statusById = new Map(registrations.map((r) => [r.sessionId, r.status]));
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const speakerById = new Map(speakers.map((p) => [p.id, p]));
  const t = now.getTime();
  // `tr`, not `t`: `t` is the current time in this page.
  const translator = await getT();
  const { t: tr, tn, locale } = translator;

  const timeline = [...sessions]
    .filter((s) => statusById.has(s.id) || s.plenary)
    .sort((a, b) => a.start.localeCompare(b.start));
  const picked = registrations.filter((r) => r.status !== "waitlist").length;
  const waiting = registrations.filter((r) => r.status === "waitlist").length;
  const going = timeline.filter((s) => statusById.get(s.id) && statusById.get(s.id) !== "waitlist");

  // Index where the "Now" marker goes (only during the event day).
  const nowIndex = t >= Date.parse(event.start) && t <= Date.parse(event.end) ? timeline.findIndex((s) => Date.parse(s.end) > t && Date.parse(s.start) > t) : -1;

  const where = (s: SessionWithStats) => {
    const r = roomById.get(s.roomId);
    return [r?.name, floorName(translator, r?.floor)].filter(Boolean).join(" · ");
  };

  const badgesFor = (s: SessionWithStats): Badge[] => {
    const status = statusById.get(s.id);
    const live = t >= Date.parse(s.start) && t < Date.parse(s.end);
    const out: Badge[] = [];
    if (live && s.type !== "break") out.push({ key: "live", label: tr("common.live"), className: "bg-tf-accent text-[var(--on-accent)] tracking-[0.08em]" });
    if (s.plenary && s.type !== "break") out.push({ key: "everyone", label: tr("my.everyone"), className: "bg-tf-sunken text-tf-text-2" });
    if (status === "checked_in") out.push({ key: "checked", label: tr("my.checkedIn"), className: "bg-tf-success-bg text-tf-success-text" });
    if (status === "waitlist") out.push({ key: "wait", label: tr("my.waitlist"), className: "bg-tf-warning-bg text-tf-warning-text" });
    if (status && !s.plenary) {
      const clash = going.find((m) => m.id !== s.id && !m.plenary && overlaps(m, s));
      if (clash)
        out.push({
          key: "overlap",
          // <Time> follows the event/my-time toggle like the rest of the timeline.
          label: (
            <>
              {tr("my.overlaps")} <Time iso={clash.start} />
            </>
          ),
          className: "border border-tf-warning-line bg-tf-surface text-tf-warning-text" });
    }
    if (s.teamsJoinUrl) out.push({ key: "teams", label: tr("my.teams"), className: "bg-tf-teams-bg text-tf-teams-text" });
    return out;
  };

  const ticket = (
    <section aria-label={tr("my.ticket")} data-theme="dark" className="tf-ticket">
      <HeroArt size={260} style={{ right: -90, top: -90 }} />
      <div className="tf-ticket__top">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-[8px] bg-tf-accent text-[11px] font-extrabold text-[var(--on-accent)]">{initials(event.name) || "TF"}</span>
          <span className="text-xs font-bold tracking-[0.08em] text-tf-text-2 uppercase">
            {event.name} · {formatDate(event.start, event.timezone, locale).replace(/^\S+\s/, "")}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tf-ticket__name">{me.name}</span>
            {me.isExternal && <span className="tf-tag-guest">{tr("my.guest")}</span>}
          </div>
          <span className="tf-ticket__org">{[me.company, me.country].filter(Boolean).join(" · ")}</span>
        </div>
      </div>
      <div className="tf-ticket__perf" aria-hidden>
        <span />
      </div>
      <div className="tf-ticket__bottom">
        <div className="tf-ticket__qr" role="img" aria-label={tr("my.ticketQr")} dangerouslySetInnerHTML={{ __html: qr }} />
        <span className="tf-ticket__id">{me.id.toUpperCase()}</span>
        <span className="tf-ticket__hint">{tr("my.showAtEntrance", { venue: event.venue.name })}</span>
      </div>
    </section>
  );

  const calendar = (
    <section className="tf-card flex flex-col gap-3" aria-labelledby="cal-title">
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-tf-info-bg text-tf-info-text">
          <CalendarPlus className="size-5" />
        </span>
        <div className="flex flex-col gap-0.5">
          <strong id="cal-title" className="text-base">
            {tr("my.calSync")}
          </strong>
          <span className="text-sm leading-5 text-tf-text-2">{tr("my.calSyncText")}</span>
        </div>
      </div>
      <a href={webcal} className="tf-btn tf-btn--inverse tf-btn--block min-h-12">
        <CalendarSync aria-hidden /> {tr("my.subscribe")}
      </a>
      <a href={feedPath} className="tf-btn tf-btn--quiet tf-btn--block text-sm">
        <Download aria-hidden /> {tr("my.download")}
      </a>
      <p className="text-xs leading-4 break-all text-tf-text-3">
        {tr("my.googleHint")} <code className="text-tf-text-2">{httpsFeed}</code>
      </p>
    </section>
  );

  return (
    <div className="tf-container flex flex-col gap-5 py-5 min-[900px]:gap-7 min-[900px]:pt-10 min-[900px]:pb-16">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5 min-[900px]:gap-1">
          <h1 className="text-[30px] leading-9 font-extrabold tracking-[-0.02em] min-[900px]:text-[40px] min-[900px]:leading-[44px] min-[900px]:tracking-[-0.03em]">
            {tr("my.title")}
          </h1>
          <span className="text-sm text-tf-text-3 min-[900px]:text-[15px]">
            {formatDate(event.start, event.timezone, locale).replace(/\s\d{4}$/, "")} · {tn("my.picked", picked)}
            {waiting > 0 && ` · ${tr("my.onWaitlist", { n: waiting })}`}
          </span>
        </div>
        <div className="flex w-full flex-wrap items-center gap-3 min-[900px]:w-auto">
          <TzToggle at={event.start} className="flex-1 min-[900px]:flex-none" />
          <Link href={`/e/${slug}/agenda`} className="tf-btn tf-btn--quiet hidden min-[900px]:inline-flex">
            {tr("my.editInAgenda")}
          </Link>
        </div>
      </header>

      <div className="flex flex-col-reverse gap-6 min-[900px]:flex-row min-[900px]:items-start min-[900px]:gap-8">
        <section className="min-w-0 min-[900px]:flex-[999_1_560px]" aria-labelledby="timeline-title">
          <h2 id="timeline-title" className="mb-3 text-xl leading-[26px] font-bold min-[900px]:sr-only">
            {tr("my.timeline")}
          </h2>

          {registrations.length === 0 && (
            <EmptyState
              className="mb-4"
              icon={<CalendarPlus />}
              title={tr("my.noBreakouts")}
              action={
                <Link href={`/e/${slug}/agenda`} className="tf-btn tf-btn--primary">
                  {tr("my.browse")}
                </Link>
              }
            >
              {tr("my.noBreakoutsText")}
            </EmptyState>
          )}

          <div className="relative">
            <span aria-hidden className="absolute top-2.5 bottom-2.5 left-[62px] w-0.5 bg-tf-line-strong min-[900px]:left-[84px]" />
            <ol className="relative flex flex-col gap-3">
              {timeline.map((s, i) => {
                const isBreak = s.type === "break";
                const status = statusById.get(s.id);
                const live = t >= Date.parse(s.start) && t < Date.parse(s.end);
                const hot = live && !isBreak && (s.plenary || (status && status !== "waitlist"));
                const people = s.speakerIds.map((id) => speakerById.get(id)?.name).filter(Boolean);
                const sub = [where(s), people.length ? people.join(", ") : null, status === "waitlist" ? "we’ll tell you if a seat frees up" : null]
                  .filter(Boolean)
                  .join(" · ");
                const badges = badgesFor(s);
                return (
                  <li key={s.id} className="contents">
                    {i === nowIndex && <NowMarker at={now.toISOString()} label={tr("my.now")} />}
                    <div className="relative flex">
                      <Time iso={s.start} className="w-12 shrink-0 pt-[18px] text-sm font-extrabold min-[900px]:w-[70px] min-[900px]:text-[15px]" />
                      <span
                        aria-hidden
                        data-track={trackKey(s.trackId)}
                        className={cn(
                          "relative z-[1] mt-[22px] ml-2 size-3.5 shrink-0 rounded-full border-2",
                          isBreak ? "border-tf-line-strong bg-tf-surface" : "border-tf-surface bg-tf-track shadow-[0_0_0_1px_var(--track)]",
                        )}
                      />
                      <Link
                        href={`/e/${slug}/sessions/${s.id}`}
                        className={cn(
                          "ml-3 flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-3 rounded-[16px] px-4 py-3.5 min-[900px]:ml-4 min-[900px]:px-5 min-[900px]:py-4",
                          isBreak
                            ? "border-[1.5px] border-dashed border-tf-line-strong"
                            : hot
                              ? "border-[1.5px] border-tf-accent bg-tf-surface shadow-[var(--ring-mine)]"
                              : "border border-tf-line bg-tf-surface hover:border-tf-line-strong",
                        )}
                      >
                        <span className="flex min-w-0 flex-1 basis-[220px] flex-col gap-1">
                          <span className={cn("text-[15px] leading-5 font-bold min-[900px]:text-[17px] min-[900px]:leading-[23px]", isBreak && "font-semibold text-tf-text-2")}>{s.title}</span>
                          <span className="text-[13px] text-tf-text-2 min-[900px]:text-sm">{sub}</span>
                        </span>
                        {badges.length > 0 && (
                          <span className="flex flex-wrap gap-1.5 min-[900px]:justify-end">
                            {badges.map((b) => (
                              <span key={b.key} className={cn("rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap", b.className)}>
                                {b.label}
                              </span>
                            ))}
                          </span>
                        )}
                      </Link>
                    </div>
                  </li>
                );
              })}
              {nowIndex === -1 && t >= Date.parse(event.start) && t <= Date.parse(event.end) && (
                <li className="contents">
                  <NowMarker at={now.toISOString()} label={tr("my.now")} />
                </li>
              )}
            </ol>
          </div>
        </section>

        <aside className="flex w-full min-w-0 flex-col gap-4 min-[900px]:max-w-[400px] min-[900px]:flex-[1_1_340px]">
          {ticket}
          {calendar}
        </aside>
      </div>
    </div>
  );
}

/** Accent "Now" line; the time follows the event/my-time toggle. */
function NowMarker({ at, label }: { at: string; label: string }) {
  return (
    <div className="relative flex min-h-6 items-center" role="note">
      <span aria-hidden className="absolute left-14 size-3.5 rounded-full bg-tf-accent shadow-[0_0_0_5px_color-mix(in_srgb,var(--accent)_20%,transparent)] min-[900px]:left-[78px]" />
      <div className="ml-[82px] flex flex-1 items-center gap-2.5 min-[900px]:ml-[108px]">
        <span className="h-0.5 flex-1 bg-tf-accent" />
        <span className="text-[13px] font-extrabold text-tf-accent-text tabular-nums">
          {label} <Time iso={at} />
        </span>
      </div>
    </div>
  );
}
