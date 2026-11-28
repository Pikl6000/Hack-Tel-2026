import { PhotosView } from "@/components/photos/photos-view";
import { loadEvent, loadPhotos } from "@/lib/event-context";

export default async function GalleryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, me, sessions } = await loadEvent(slug);
  const photos = await loadPhotos(slug);
  const isOrganizer = me?.role === "organizer" && me.eventId === event.id;

  return <PhotosView slug={slug} photos={photos} sessions={sessions.map(({ id, title }) => ({ id, title }))} isOrganizer={isOrganizer} />;
}
