import { AgendaView } from "@/components/agenda-view";
import { TzToggle } from "@/components/tz";
import { loadEvent } from "@/lib/event-context";
import type { RegistrationStatus } from "@hacktel/shared";

export default async function AgendaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, rooms, tracks, speakers, me, registrations } = await loadEvent(slug);
  const myStatus: Record<string, RegistrationStatus> = Object.fromEntries(registrations.map((r) => [r.sessionId, r.status]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Agenda</h1>
          <p className="text-muted-foreground">
            {sessions.filter((s) => !s.plenary).length} breakout sessions in {rooms.filter((r) => !["r-foyer", "r-terrace"].includes(r.id)).length} rooms. Pick one per slot.
          </p>
        </div>
        <TzToggle at={event.start} />
      </div>
      <AgendaView slug={slug} sessions={sessions} rooms={rooms} tracks={tracks} speakers={speakers} myStatus={myStatus} loggedIn={!!me} />
    </div>
  );
}
