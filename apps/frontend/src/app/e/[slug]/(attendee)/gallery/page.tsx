import { PhotosView } from "@/components/photos/photos-view";
import { loadEvent, loadPhotoGallery } from "@/lib/event-context";

export default async function GalleryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ album?: string | string[] }>;
}) {
  const { slug } = await params;
  const { album } = await searchParams;
  const { event, me, sessions, rooms } = await loadEvent(slug);
  const isOrganizer = me?.role === "organizer" && me.eventId === event.id;
  const { photos, availableUntil, expired } = await loadPhotoGallery(slug, isOrganizer);
  const roomName = new Map(rooms.map((room) => [room.id, room.name]));

  return (
    <PhotosView
      slug={slug}
      photos={photos}
      sessions={sessions.map(({ id, title, start, end, roomId }) => ({ id, title, start, end, room: roomName.get(roomId) }))}
      isOrganizer={isOrganizer}
      album={typeof album === "string" ? album : undefined}
      availableUntil={availableUntil}
      expired={expired}
      timezone={event.timezone}
    />
  );
}
