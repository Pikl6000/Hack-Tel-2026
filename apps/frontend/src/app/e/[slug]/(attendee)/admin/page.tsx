import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { Star } from "lucide-react";
import { AdminSessionsTable } from "@/components/admin-sessions-table";
import { AnnouncementForm } from "@/components/announcement-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadEvent, loadEventFeedback } from "@/lib/event-context";

export default async function AdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, rooms, me } = await loadEvent(slug);
  if (me?.role !== "organizer" || me.eventId !== event.id) redirect(`/e/${slug}/login?next=/e/${slug}/admin`);

  const feedback = await loadEventFeedback(slug);
  const feedbackCountBySession = new Map(feedback.sessions.map((f) => [f.sessionId, f.count]));

  const roomNames = Object.fromEntries(rooms.map((r) => [r.id, r.name]));
  const breakouts = sessions.filter((s) => !s.plenary);
  const adminSessions = sessions.filter(
    (s) => s.type !== "break" || (feedbackCountBySession.get(s.id) ?? 0) > 0,
  );
  const totalGoing = breakouts.reduce((n, s) => n + s.stats.going, 0);
  const totalWait = breakouts.reduce((n, s) => n + s.stats.waitlist, 0);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Organizer</h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Breakout seats booked" value={totalGoing} />
        <Stat label="On waitlists" value={totalWait} />
        <Stat label="Full sessions" value={breakouts.filter((s) => s.stats.going >= s.stats.capacity).length} />
        <Stat
          label={
            feedback.totalCount > 0
              ? `Avg rating (${feedback.totalCount} ${feedback.totalCount === 1 ? "response" : "responses"})`
              : "Avg rating"
          }
          value={
            feedback.average !== null ? (
              <span className="inline-flex items-center gap-1.5">
                <Star className="size-6 fill-amber-400 text-amber-400" />
                {feedback.average.toFixed(1)}
              </span>
            ) : (
              "—"
            )
          }
        />
      </div>

      <Card>
        <CardHeader><CardTitle>Send an announcement</CardTitle></CardHeader>
        <CardContent>
          <AnnouncementForm slug={slug} />
          <p className="mt-2 text-xs text-muted-foreground">Shown on every attendee’s screen. With Microsoft 365 connected it is also posted to the event’s Teams channel.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Session fill rate &amp; feedback</CardTitle>
          <CardDescription>Click any session’s rating to inspect the breakdown and attendee comments.</CardDescription>
        </CardHeader>
        <CardContent>
          <AdminSessionsTable
            slug={slug}
            sessions={adminSessions}
            roomNames={roomNames}
            feedback={feedback.sessions}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl border p-5">
      <p className="text-3xl font-bold tabular-nums">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
