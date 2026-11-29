import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, CalendarCog, Sparkles } from "lucide-react";
import type { AdminEventResponse, EventResponse, PeopleResponse, PhotosResponse, SessionsResponse } from "@hacktel/shared";
import { EventForm } from "@/components/admin/event-form";
import { EventPhotos } from "@/components/admin/event-photos";
import { EventStatusToggle } from "@/components/admin/event-status-toggle";
import { PeopleRoles } from "@/components/admin/people-roles";
import { SetupChecklist } from "@/components/admin/setup-checklist";
import { Badge } from "@/components/ui/badge";
import { BackendError, api } from "@/lib/api";
import { requireAdminPage } from "@/lib/admin-context";

export default async function AdminEventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await requireAdminPage(`/admin/events/${slug}`);
  const path = `/api/admin/events/${encodeURIComponent(slug)}`;
  const publicPath = `/api/events/${encodeURIComponent(slug)}`;
  let data: [AdminEventResponse, PeopleResponse, EventResponse, SessionsResponse, PhotosResponse];
  try {
    data = await Promise.all([
      api<AdminEventResponse>(path),
      api<PeopleResponse>(`${path}/people`),
      api<EventResponse>(publicPath),
      api<SessionsResponse>(`${publicPath}/sessions`),
      api<PhotosResponse>(`${publicPath}/photos/all`),
    ]);
  } catch (e) {
    if (e instanceof BackendError && e.status === 404) notFound();
    throw e;
  }
  const [{ event }, { people }, { rooms }, { sessions }, { photos }] = data;
  const roomName = new Map(rooms.map((room) => [room.id, room.name]));
  const organizers = people.filter((p) => p.role === "organizer").length;

  return (
    <div className="tf-container flex flex-col gap-5 py-6 min-[900px]:py-8">
      <Link href="/admin" className="tf-link self-start">
        <ArrowLeft className="mr-1 size-4" aria-hidden /> All events
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="tf-overline">/e/{event.slug}</span>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.02em]">{event.name}</h1>
            {event.status === "draft" && (
              <Badge variant="outline" className="border-tf-warning-line bg-tf-warning-bg text-tf-warning-text font-semibold">
                Draft
              </Badge>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/events/${event.slug}/program`} className="tf-btn tf-btn--primary">
            <CalendarCog aria-hidden /> Edit program
          </Link>
          <Link href={`/admin/events/${event.slug}/ai`} className="tf-btn tf-btn--secondary">
            <Sparkles aria-hidden /> Edit with AI
          </Link>
          <Link href={`/e/${event.slug}`} className="tf-btn tf-btn--ghost">
            <ArrowUpRight aria-hidden /> Open event
          </Link>
          <Link href={`/e/${event.slug}/admin`} className="tf-btn tf-btn--ghost">
            <ArrowUpRight aria-hidden /> Organizer dashboard
          </Link>
        </div>
      </div>

      <EventStatusToggle slug={event.slug} status={event.status ?? "published"} />

      <SetupChecklist slug={event.slug} rooms={rooms.length} sessions={sessions.length} organizers={organizers} />

      <div className="flex flex-wrap items-start gap-6">
        <section className="tf-card flex min-w-0 flex-[1_1_420px] flex-col gap-4 p-6" aria-labelledby="settings-title">
          <h2 id="settings-title" className="text-xl leading-[26px] font-bold">
            Event settings
          </h2>
          <EventForm event={event} />
        </section>
        <section className="tf-card flex min-w-0 flex-[1_1_420px] flex-col gap-4 p-6" aria-labelledby="roles-title">
          <div className="flex flex-col gap-1">
            <h2 id="roles-title" className="text-xl leading-[26px] font-bold">
              People &amp; roles
            </h2>
            <p className="text-[13px] text-tf-text-2">Organizers see the organizer dashboard of this event and post announcements.</p>
          </div>
          <PeopleRoles slug={event.slug} people={people} />
        </section>
      </div>

      <EventPhotos
        slug={event.slug}
        timezone={event.timezone}
        sessions={sessions.map(({ id, title, start, roomId }) => ({ id, title, start, room: roomName.get(roomId) }))}
        photos={photos}
      />
    </div>
  );
}
