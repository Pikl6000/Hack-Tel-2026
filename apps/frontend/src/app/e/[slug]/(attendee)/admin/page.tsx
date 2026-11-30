import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarCog, FileText, QrCode, ScanLine, ShieldCheck, Sparkles, Star } from "lucide-react";
import { AdminSessionsTable } from "@/components/admin-sessions-table";
import { AnnouncementForm } from "@/components/announcement-form";
import { AnnouncementList } from "@/components/announcements/announcement-list";
import { AutoRefresh } from "@/components/auto-refresh";
import { OrganizerOnly } from "@/components/admin/organizer-only";
import { loadAllAnnouncements, loadEventAccess, loadEventFeedback } from "@/lib/event-context";
import { formatTime } from "@hacktel/shared";

export default async function AdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, rooms, me, isOrganizer, now } = await loadEventAccess(slug);
  if (!isOrganizer) {
    if (!me) redirect(`/e/${slug}/login?next=${encodeURIComponent(`/e/${slug}/admin`)}`);
    return <OrganizerOnly slug={slug} eventName={event.name} name={me.name} email={me.email} role={me.role} next={`/e/${slug}/admin`} />;
  }

  const [feedback, announcements] = await Promise.all([loadEventFeedback(slug), loadAllAnnouncements(slug)]);
  const feedbackCountBySession = new Map(feedback.sessions.map((f) => [f.sessionId, f.count]));

  const roomNames = Object.fromEntries(rooms.map((r) => [r.id, r.name]));
  const breakouts = sessions.filter((s) => !s.plenary);
  const fill = (s: (typeof sessions)[number]) => s.stats.going / Math.max(1, s.stats.capacity);
  // Breakouts sorted by fill (fullest first), then plenary/break rows that have feedback.
  const adminSessions = [
    ...breakouts.filter((s) => s.type !== "break").sort((a, b) => fill(b) - fill(a)),
    ...sessions.filter((s) => s.plenary && (s.type !== "break" || (feedbackCountBySession.get(s.id) ?? 0) > 0)),
  ];
  const totalGoing = breakouts.reduce((n, s) => n + s.stats.going, 0);
  const totalSeats = breakouts.reduce((n, s) => n + s.stats.capacity, 0);
  const totalWait = breakouts.reduce((n, s) => n + s.stats.waitlist, 0);
  const totalChecked = sessions.reduce((n, s) => n + s.stats.checkedIn, 0);
  const full = breakouts.filter((s) => s.stats.going >= s.stats.capacity);

  return (
    <div className="tf-container flex flex-col gap-6 py-6 min-[900px]:py-8">
      <AutoRefresh seconds={60} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-extrabold tracking-[0.08em] text-tf-accent-text uppercase">Organizer</span>
          <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] min-[900px]:text-[36px] min-[900px]:leading-[42px]">
            Event control
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-tf-text-3 tabular-nums">Live data · updated {formatTime(now.toISOString(), event.timezone)}</span>
          <Link href={`/e/${slug}/admin/program`} className="tf-btn tf-btn--secondary">
            <CalendarCog aria-hidden /> Edit program
          </Link>
          <Link href={`/e/${slug}/admin/ai`} className="tf-btn tf-btn--secondary">
            <Sparkles aria-hidden /> Edit with AI
          </Link>
          <Link href={`/e/${slug}/admin/scan`} className="tf-btn tf-btn--primary">
            <ScanLine aria-hidden />
            Ticket scanner
          </Link>
          <Link href={`/e/${slug}/admin/qr`} className="tf-btn tf-btn--secondary">
            <QrCode aria-hidden />
            Door QR codes
          </Link>
          <Link href={`/e/${slug}/admin/photos`} className="tf-btn tf-btn--secondary">
            <ShieldCheck aria-hidden />
            Photo control
          </Link>
          <Link href={`/e/${slug}/admin/materials`} className="tf-btn tf-btn--secondary">
            <FileText aria-hidden />
            Materials
          </Link>
        </div>
      </div>

      <section aria-label="Key numbers" className="flex flex-wrap gap-4">
        <Stat highlight label="Breakout seats booked" value={totalGoing} sub={`of ${totalSeats} seats · ${Math.round((totalGoing / Math.max(1, totalSeats)) * 100)} %`} />
        <Stat label="On waitlists" value={totalWait} sub={`${full.length} ${full.length === 1 ? "session is" : "sessions are"} full`} />
        <Stat label="Checked in" value={totalChecked} sub="Across all sessions" />
        <Stat
          label="Average rating"
          value={
            feedback.average !== null ? (
              <span className="inline-flex items-center gap-2">
                <Star className="size-7 fill-[var(--cap-busy)] text-[var(--cap-busy)]" aria-hidden />
                {feedback.average.toFixed(1)}
              </span>
            ) : (
              "—"
            )
          }
          sub={feedback.totalCount > 0 ? `${feedback.totalCount} ${feedback.totalCount === 1 ? "response" : "responses"}` : "No feedback yet"}
        />
      </section>

      <div className="flex flex-wrap items-start gap-6">
        <section className="tf-card flex min-w-0 flex-[1_1_380px] flex-col gap-4 p-6" aria-labelledby="composer-title">
          <h2 id="composer-title" className="text-xl leading-[26px] font-bold">
            Send announcement
          </h2>
          <AnnouncementForm slug={slug} eventName={event.name} timezone={event.timezone} now={now} />
          <div className="flex flex-col gap-2 border-t border-tf-line pt-4">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="tf-overline">Announcements</h3>
              <span className="text-[12px] text-tf-text-3">{announcements.length} total · drafts &amp; scheduled included</span>
            </div>
            <AnnouncementList slug={slug} announcements={announcements} timezone={event.timezone} now={now} />
          </div>
        </section>

        <section className="tf-card flex min-w-0 flex-[999_1_560px] flex-col px-0 pt-6 pb-2" aria-labelledby="fill-title">
          <div className="flex flex-wrap items-baseline justify-between gap-3 px-6 pb-3">
            <h2 id="fill-title" className="text-xl leading-[26px] font-bold">
              Session fill rate &amp; feedback
            </h2>
            <span className="text-[13px] text-tf-text-3">
              Sorted by fill · {breakouts.filter((s) => s.type !== "break").length} breakouts ·{" "}
              <Link href={`/e/${slug}/display`} className="tf-link min-h-0 text-[13px]">
                Venue display
              </Link>
            </span>
          </div>
          <p className="px-6 pb-3 text-[13px] text-tf-text-2">Select a rating to see the breakdown and attendee comments.</p>
          <AdminSessionsTable slug={slug} sessions={adminSessions} roomNames={roomNames} feedback={feedback.sessions} />
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, highlight }: { label: string; value: ReactNode; sub: string; highlight?: boolean }) {
  return (
    <div
      // Plain template string (no cn): keeps this card independent of the page's other imports.
      className={`flex min-w-[200px] flex-[1_1_220px] flex-col gap-1 rounded-[16px] border p-5 text-tf-text ${
        highlight ? "border-tf-accent-subtle-line bg-tf-accent-subtle" : "border-tf-line bg-tf-surface"
      }`}
    >
      <span className="text-[13px] font-semibold text-tf-text-2">{label}</span>
      <span className="text-[40px] leading-[44px] font-extrabold tracking-[-0.03em] tabular-nums">{value}</span>
      <span className="text-[13px] text-tf-text-3">{sub}</span>
    </div>
  );
}
