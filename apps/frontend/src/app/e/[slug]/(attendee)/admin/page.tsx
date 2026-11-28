import { redirect } from "next/navigation";
import { AnnouncementForm } from "@/components/announcement-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadEvent } from "@/lib/event-context";

export default async function AdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { sessions, rooms, me } = await loadEvent(slug);
  if (me?.role !== "organizer") redirect(`/e/${slug}/login?next=/e/${slug}/admin`);

  const roomName = new Map(rooms.map((r) => [r.id, r.name]));
  const breakouts = sessions.filter((s) => !s.plenary);
  const totalGoing = breakouts.reduce((n, s) => n + s.stats.going, 0);
  const totalWait = breakouts.reduce((n, s) => n + s.stats.waitlist, 0);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Organizer</h1>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Breakout seats booked" value={totalGoing} />
        <Stat label="On waitlists" value={totalWait} />
        <Stat label="Full sessions" value={breakouts.filter((s) => s.stats.going >= s.stats.capacity).length} />
      </div>

      <Card>
        <CardHeader><CardTitle>Send an announcement</CardTitle></CardHeader>
        <CardContent>
          <AnnouncementForm slug={slug} />
          <p className="mt-2 text-xs text-muted-foreground">Shown on every attendee’s screen. With Microsoft 365 connected it is also posted to the event’s Teams channel.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Session fill rate</CardTitle></CardHeader>
        <CardContent>
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr><th className="py-1.5">Session</th><th>Room</th><th className="text-right">Booked</th><th className="text-right">Waitlist</th><th className="text-right">Checked in</th></tr>
            </thead>
            <tbody>
              {breakouts.map((s) => (
                <tr key={s.id} className="border-t">
                  <td className="py-1.5 pr-2">{s.title}</td>
                  <td className="text-muted-foreground">{roomName.get(s.roomId)}</td>
                  <td className="text-right tabular-nums">{s.stats.going}/{s.stats.capacity}</td>
                  <td className="text-right tabular-nums">{s.stats.waitlist}</td>
                  <td className="text-right tabular-nums">{s.stats.checkedIn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border p-5">
      <p className="text-3xl font-bold tabular-nums">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
