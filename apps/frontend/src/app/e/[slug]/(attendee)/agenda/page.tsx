import { AgendaView } from "@/components/agenda-view";
import { loadEvent } from "@/lib/event-context";
import { formatDate } from "@hacktel/shared";
import { getLocale } from "@/lib/i18n/server";
import type { RegistrationStatus } from "@hacktel/shared";

export default async function AgendaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, sessions, rooms, tracks, speakers, me, registrations } = await loadEvent(slug);
  const locale = await getLocale();
  const myStatus: Record<string, RegistrationStatus> = Object.fromEntries(registrations.map((r) => [r.sessionId, r.status]));

  return (
    <AgendaView
      slug={slug}
      sessions={sessions}
      rooms={rooms}
      tracks={tracks}
      speakers={speakers}
      myStatus={myStatus}
      loggedIn={!!me}
      context={`${formatDate(event.start, event.timezone, locale)} · ${event.venue.name}`}
      eventStart={event.start}
    />
  );
}
