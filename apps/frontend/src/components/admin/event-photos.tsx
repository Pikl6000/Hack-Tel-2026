"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CloudDownload, Images } from "lucide-react";
import { formatTime, type PhotoDto } from "@hacktel/shared";
import { PhotoUpload } from "@/components/photo-upload";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Album id of photos without a session, same as in the gallery (`?album=event`). */
const EVENT_ALBUM = "event";
const RECENT = 8;

type AlbumSession = { id: string; title: string; start: string; room?: string };

/**
 * Platform admin: add photos to an event from its admin page (#141). The admin picks the album
 * (whole event or a session); the upload is the same dialog organizers use in the gallery.
 */
export function EventPhotos({ slug, timezone, sessions, photos }: {
  slug: string;
  timezone: string;
  sessions: AlbumSession[];
  photos: PhotoDto[];
}) {
  const selectId = useId();
  const [album, setAlbum] = useState(EVENT_ALBUM);
  const sessionIds = new Set(sessions.map((s) => s.id));
  const albumOf = (photo: PhotoDto) => (photo.sessionId && sessionIds.has(photo.sessionId) ? photo.sessionId : EVENT_ALBUM);
  const count = (id: string) => photos.filter((photo) => albumOf(photo) === id).length;
  const ordered = [...sessions].sort((a, b) => a.start.localeCompare(b.start));
  const albums = new Set(photos.map(albumOf)).size;
  const recent = [...photos].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, RECENT);
  const gallery = `/e/${slug}/gallery`;
  const selected = ordered.find((s) => s.id === album);
  const label = (s: AlbumSession) => `${formatTime(s.start, timezone)} · ${s.title}`;

  return (
    <section className="tf-card flex flex-col gap-4 p-6" aria-labelledby="photos-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="photos-title" className="text-xl leading-[26px] font-bold">
            Photos
          </h2>
          <p className="text-[13px] text-tf-text-2">
            {photos.length} {photos.length === 1 ? "photo" : "photos"} in {albums} {albums === 1 ? "album" : "albums"}. Photos appear in the event gallery, grouped by session.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/e/${encodeURIComponent(slug)}/admin/photos?album=${encodeURIComponent(album)}`} className="tf-btn tf-btn--secondary">
            <CloudDownload aria-hidden /> Photo control &amp; Drive import
          </Link>
          <Link href={gallery} className="tf-btn tf-btn--ghost">
            <ArrowUpRight aria-hidden /> Open gallery
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={selectId} className="text-sm font-bold text-tf-text">
          Album
        </Label>
        <Select value={album} onValueChange={(value) => value && setAlbum(value)}>
          <SelectTrigger id={selectId} className="h-12 w-full max-w-xl rounded-[12px] border-tf-line-strong bg-tf-surface px-3.5 text-sm font-semibold">
            <SelectValue placeholder="Choose an album">{selected ? label(selected) : "Whole event"}</SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value={EVENT_ALBUM}>
              <span className="flex flex-col py-0.5">
                <span className="font-semibold">Whole event</span>
                <span className="text-xs text-tf-text-3 tabular-nums">Moments not tied to a session · {count(EVENT_ALBUM)} photos</span>
              </span>
            </SelectItem>
            {ordered.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                <span className="flex flex-col py-0.5">
                  <span className="font-semibold">{s.title}</span>
                  <span className="text-xs text-tf-text-3 tabular-nums">
                    {formatTime(s.start, timezone)}
                    {s.room ? ` · ${s.room}` : ""} · {count(s.id)} photos
                  </span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex flex-wrap items-center gap-3">
          {/* Remounts per album so the dialog always uploads into the chosen one. */}
          <PhotoUpload key={album} slug={slug} sessionId={album === EVENT_ALBUM ? undefined : album} />
          <Link href={`${gallery}?album=${encodeURIComponent(album)}`} className="tf-link text-sm">
            <Images className="mr-1 size-4" aria-hidden /> View this album ({count(album)})
          </Link>
        </div>
      </div>

      {recent.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-bold">Latest photos</h3>
          <ul className="grid grid-cols-4 gap-2 min-[700px]:grid-cols-8">
            {recent.map((photo) => (
              <li key={photo.id}>
                <Link
                  href={`${gallery}?album=${encodeURIComponent(albumOf(photo))}&photo=${encodeURIComponent(photo.id)}`}
                  className="block overflow-hidden rounded-[var(--radius-md)] border border-tf-line bg-tf-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tf-accent"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.thumbUrl}
                    alt={photo.caption || `Photo by ${photo.uploaderName}`}
                    loading="lazy"
                    className={`aspect-square w-full object-cover ${photo.status && photo.status !== "published" ? "opacity-55" : ""}`}
                  />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
