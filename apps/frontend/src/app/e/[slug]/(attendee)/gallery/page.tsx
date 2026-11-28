import Link from "next/link";
import { PhotoUpload } from "@/components/photo-upload";
import { buttonVariants } from "@/components/ui/button";
import { loadEvent, loadPhotos } from "@/lib/event-context";

export default async function GalleryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { me } = await loadEvent(slug);
  const photos = await loadPhotos(slug);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Gallery</h1>
        <p className="text-muted-foreground">Photos shared by attendees. Stored in the event’s SharePoint library once connected.</p>
      </div>

      {me ? (
        <PhotoUpload slug={slug} />
      ) : (
        <Link href={`/e/${slug}/login?next=/e/${slug}/gallery`} className={buttonVariants({ variant: "outline" })}>
          Sign in to share photos
        </Link>
      )}

      {photos.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No photos yet — be the first!</p>
      ) : (
        <div className="columns-2 gap-3 sm:columns-3 lg:columns-4">
          {photos.map((p) => (
            <figure key={p.id} className="mb-3 break-inside-avoid overflow-hidden rounded-xl border">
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
