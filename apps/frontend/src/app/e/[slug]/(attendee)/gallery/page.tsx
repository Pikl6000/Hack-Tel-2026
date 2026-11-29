import { PhotosView } from "@/components/photos/photos-view";
import { loadAllPhotos, loadEvent, loadPhotos } from "@/lib/event-context";

export default async function GalleryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, me, sessions } = await loadEvent(slug);
  const isOrganizer = me?.role === "organizer" && me.eventId === event.id;
  const photos = isOrganizer ? await loadAllPhotos(slug) : await loadPhotos(slug);

  return <PhotosView slug={slug} photos={photos} sessions={sessions.map(({ id, title }) => ({ id, title }))} isOrganizer={isOrganizer} />;
}
