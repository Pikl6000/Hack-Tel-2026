import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DEFAULT_PHOTO_RETENTION_DAYS, type PhotoCheckSettingsResponse, type PhotoImport, type PhotoReviewResponse } from "@hacktel/shared";
import { OrganizerOnly } from "@/components/admin/organizer-only";
import { PhotoControl } from "@/components/admin/photo-control";
import { PhotoRetentionCard } from "@/components/admin/photo-retention-card";
import { api } from "@/lib/api";
import { loadEventAccess } from "@/lib/event-context";

/** Organizer & platform admin: "additional photo control" for the NO PHOTO sticker (#89, docs/PHOTO_CHECK.md). */
export default async function AdminPhotosPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ album?: string | string[] }>;
}) {
  const { slug } = await params;
  const { album } = await searchParams;
  const { event, sessions, rooms, me, isOrganizer } = await loadEventAccess(slug);
  if (!isOrganizer) {
    if (!me) redirect(`/e/${slug}/login?next=${encodeURIComponent(`/e/${slug}/admin/photos`)}`);
    return <OrganizerOnly slug={slug} eventName={event.name} name={me.name} email={me.email} role={me.role} next={`/e/${slug}/admin/photos`} />;
  }
  const [settings, review, imports] = await Promise.all([
    api<PhotoCheckSettingsResponse>(`/api/events/${slug}/photo-check`),
    api<PhotoReviewResponse>(`/api/events/${slug}/photos/review`),
    api<{ imports: PhotoImport[] }>(`/api/events/${slug}/photo-imports`),
  ]);
  const roomName = new Map(rooms.map((room) => [room.id, room.name]));
  const albumSessions = sessions.map(({ id, title, start, roomId }) => ({ id, title, start, room: roomName.get(roomId) }));
  const rawAlbum = typeof album === "string" ? album : undefined;
  const initialAlbum = rawAlbum && albumSessions.some((s) => s.id === rawAlbum) ? rawAlbum : "event";

  return (
    <div className="tf-container flex flex-col gap-6 py-6 min-[900px]:py-8">
      <div className="flex flex-col gap-2">
        <Link href={`/e/${slug}/admin`} className="tf-link self-start text-sm">
          <ArrowLeft aria-hidden className="size-4" /> Event control
        </Link>
        <span className="text-xs font-extrabold tracking-[0.08em] text-tf-accent-text uppercase">Organizer</span>
        <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.02em] min-[900px]:text-[36px] min-[900px]:leading-[42px]">
          Photo control
        </h1>
        <p className="max-w-[640px] text-[15px] text-tf-text-2">
          Guests who do not want to be photographed wear a sticker. With additional photo control on, every new photo is checked by AI
          before it appears in the gallery; photos with the sticker wait here for your decision.
        </p>
      </div>
      <PhotoRetentionCard
        slug={slug}
        eventEnd={event.end}
        timezone={event.timezone}
        initialDays={event.photoRetentionDays ?? DEFAULT_PHOTO_RETENTION_DAYS}
      />
      <PhotoControl
        slug={slug}
        timezone={event.timezone}
        sessions={albumSessions}
        initialAlbum={initialAlbum}
        initialSettings={settings}
        initialReview={review.photos}
        initialImport={imports.imports[0] ?? null}
        initialSourceUrl={event.photoSourceUrl ?? ""}
        demoLocalFolder={event.id === "ev-techforward-2027" ? `local:${event.id}` : undefined}
      />
    </div>
  );
}
