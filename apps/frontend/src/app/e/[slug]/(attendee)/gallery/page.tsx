import { DeletePhotoButton } from "@/components/delete-photo-button";
import { PhotoUpload } from "@/components/photo-upload";
import { loadEvent, loadPhotos } from "@/lib/event-context";

export default async function GalleryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, me } = await loadEvent(slug);
  const photos = await loadPhotos(slug);
  const isOrganizer = me?.role === "organizer" && me.eventId === event.id;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Gallery</h1>
        <p className="text-muted-foreground">Photos from the event, shared by the organizers. Stored in the event’s SharePoint library once connected.</p>
      </div>

      {isOrganizer && <PhotoUpload slug={slug} />}

      {photos.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
          {isOrganizer ? "No photos yet — add the first one." : "No photos yet. Check back during the event."}
        </p>
      ) : (
        <div className="columns-2 gap-3 sm:columns-3 lg:columns-4">
          {photos.map((p) => (
            <figure key={p.id} className="relative mb-3 break-inside-avoid overflow-hidden rounded-xl border">
              {isOrganizer && <DeletePhotoButton photoId={p.id} className="absolute top-2 right-2" />}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.caption ?? `Photo by ${p.uploaderName}`} loading="lazy" className="w-full" />
              <figcaption className="p-2 text-xs text-muted-foreground">
                {p.caption && <span className="block text-sm text-foreground">{p.caption}</span>}
                {p.uploaderName}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
