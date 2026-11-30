"use client";

import Link from "next/link";
import { useT } from "@/components/i18n";
import { ArrowLeft, Camera, EyeOff, Images, ShieldCheck } from "lucide-react";
import { formatDate, type PhotoDto } from "@hacktel/shared";
import { DeletePhotoButton } from "@/components/delete-photo-button";
import { ModeratePhotoButton } from "@/components/moderate-photo-button";
import { PhotoUpload } from "@/components/photo-upload";
import { PhotoLightbox, usePhotoLightbox } from "@/components/photos/photo-lightbox";
import { EmptyState } from "@/components/tf/empty-state";
import { TimeRange } from "@/components/tz";
import { Badge } from "@/components/ui/badge";

const isHiddenPhoto = (photo: PhotoDto) => Boolean(photo.status && photo.status !== "published");

/** Album ids that are not session ids. */
const EVENT_ALBUM = "event";
const ALL_ALBUM = "all";
const HIDDEN_ALBUM = "hidden";

export type AlbumSession = { id: string; title: string; start: string; end: string; room?: string };

type Album = {
  id: string;
  title: string;
  photos: PhotoDto[];
  session?: AlbumSession;
};

const byTime = (a: PhotoDto, b: PhotoDto) => a.createdAt.localeCompare(b.createdAt);

/**
 * Photo gallery grouped into albums: one for the whole event (photos without a session) and one per
 * session with photos. `album` (from `?album=`) opens one album; `all` and `hidden` are extra views.
 */
export function PhotosView({
  slug,
  photos,
  sessions,
  isOrganizer,
  album,
  availableUntil,
  expired = false,
  timezone = "Europe/Bratislava",
}: {
  slug: string;
  photos: PhotoDto[];
  sessions: AlbumSession[];
  isOrganizer: boolean;
  album?: string;
  availableUntil?: string;
  expired?: boolean;
  timezone?: string;
}) {
  const { t, tn, locale } = useT();
  const untilLabel = availableUntil ? formatDate(availableUntil, timezone, locale) : null;
  const base = `/e/${slug}/gallery`;
  const sessionById = new Map(sessions.map((session) => [session.id, session]));
  const hiddenCount = isOrganizer ? photos.filter(isHiddenPhoto).length : 0;

  // Every album, empty ones included: an empty album can still be opened (e.g. after its last photo
  // was deleted) and organizers can upload into it. The overview lists only albums with photos.
  const allAlbums: Album[] = [
    {
      id: EVENT_ALBUM,
      title: t("photos.albumEvent"),
      // Photos of a session that no longer exists also land here.
      photos: photos.filter((photo) => !photo.sessionId || !sessionById.has(photo.sessionId)).sort(byTime),
    },
    ...[...sessions]
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((session) => ({
        id: session.id,
        title: session.title,
        session,
        photos: photos.filter((photo) => photo.sessionId === session.id).sort(byTime),
      })),
  ];
  const albums = allAlbums.filter((a) => a.photos.length > 0);

  const current: Album | null | undefined = !album
    ? undefined
    : album === ALL_ALBUM
      ? { id: ALL_ALBUM, title: t("photos.allPhotos"), photos }
      : album === HIDDEN_ALBUM && isOrganizer
        ? { id: HIDDEN_ALBUM, title: t("photos.hidden"), photos: photos.filter(isHiddenPhoto) }
        : (allAlbums.find((a) => a.id === album) ?? null);

  return current === undefined ? (
    <AlbumList
      slug={slug}
      base={base}
      photos={photos}
      albums={albums}
      hiddenCount={hiddenCount}
      isOrganizer={isOrganizer}
      untilLabel={untilLabel}
      expired={expired}
    />
  ) : (
    <AlbumView
      slug={slug}
      base={base}
      album={current}
      sessionById={sessionById}
      isOrganizer={isOrganizer}
      emptyTitle={expired ? t("photos.expiredTitle") : photos.length === 0 ? t("photos.none") : t("photos.noneInView")}
      untilLabel={untilLabel}
      expired={expired}
      tn={tn}
    />
  );
}

function AlbumList({
  slug,
  base,
  photos,
  albums,
  hiddenCount,
  isOrganizer,
  untilLabel,
  expired,
}: {
  slug: string;
  base: string;
  photos: PhotoDto[];
  albums: Album[];
  hiddenCount: number;
  isOrganizer: boolean;
  untilLabel: string | null;
  expired: boolean;
}) {
  const { t, tn } = useT();
  return (
    <>
      <header className="border-b border-tf-line bg-tf-surface">
        <div className="tf-container flex flex-col gap-4 py-5 min-[900px]:flex-row min-[900px]:items-end min-[900px]:justify-between min-[900px]:py-8">
          <div className="space-y-1">
            <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.03em] min-[900px]:text-[48px] min-[900px]:leading-[52px]">{t("photos.title")}</h1>
            <p className="text-sm text-tf-text-3 min-[900px]:text-[15px]" aria-live="polite">
              {expired && untilLabel
                ? t("photos.expiredBadge", { date: untilLabel })
                : `${tn("photos.albumCount", albums.length)} · ${tn("photos.count", photos.length)}${untilLabel ? ` · ${t("photos.availableUntil", { date: untilLabel })}` : ""}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 min-[900px]:gap-3">
            {photos.length > 0 && (
              <Link href={`${base}?album=${ALL_ALBUM}`} className="tf-btn tf-btn--secondary">
                <Images aria-hidden /> {t("photos.allPhotos")}
              </Link>
            )}
            {hiddenCount > 0 && (
              <Link href={`${base}?album=${HIDDEN_ALBUM}`} className="tf-btn tf-btn--ghost">
                <EyeOff aria-hidden /> {t("photos.hidden")} ({hiddenCount})
              </Link>
            )}
            {isOrganizer && (
              <Link href={`/e/${encodeURIComponent(slug)}/admin/photos`} className="tf-btn tf-btn--secondary">
                <ShieldCheck aria-hidden /> {t("top.photoControl")}
              </Link>
            )}
            {isOrganizer && !expired && <PhotoUpload slug={slug} variant="gallery" />}
          </div>
        </div>
      </header>

      <div className={`tf-container py-6 min-[900px]:py-8 ${isOrganizer ? "pb-28 min-[900px]:pb-12" : ""}`}>
        {albums.length === 0 ? (
          <EmptyState headingLevel="h2" icon={<Camera className="size-10" />} title={expired ? t("photos.expiredTitle") : t("photos.none")}>
            {expired
              ? untilLabel
                ? t("photos.expiredText", { date: untilLabel })
                : t("photos.expiredTitle")
              : isOrganizer
                ? t("photos.noneOrganizer")
                : t("photos.noneAttendee")}
          </EmptyState>
        ) : (
          <ul className="grid grid-cols-2 gap-3 min-[900px]:grid-cols-3 min-[900px]:gap-5 min-[1200px]:grid-cols-4" aria-label={t("photos.albums")}>
            {albums.map((a) => {
              const cover = a.photos.find((photo) => !isHiddenPhoto(photo)) ?? a.photos[0];
              return (
                <li key={a.id}>
                  <Link
                    href={`${base}?album=${encodeURIComponent(a.id)}`}
                    className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-md)] border border-tf-line bg-tf-surface transition-colors hover:border-tf-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tf-accent"
                  >
                    <div className="relative aspect-[4/3] overflow-hidden bg-tf-sunken">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={cover.thumbUrl} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                      <span aria-hidden className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-xs font-semibold text-white tabular-nums">
                        <Images className="size-3.5" aria-hidden /> {a.photos.length}
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col gap-0.5 p-3 min-[900px]:p-4">
                      <p className="line-clamp-2 text-[14px] leading-[19px] font-semibold min-[900px]:text-base min-[900px]:leading-[22px]">{a.title}</p>
                      <p className="text-xs text-tf-text-3">
                        {a.session ? (
                          <>
                            <TimeRange start={a.session.start} end={a.session.end} />
                            {a.session.room && ` · ${a.session.room}`}
                          </>
                        ) : (
                          t("photos.event")
                        )}
                        <span className="sr-only"> · {tn("photos.inAlbum", a.photos.length)}</span>
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}

function AlbumView({
  slug,
  base,
  album,
  sessionById,
  isOrganizer,
  emptyTitle,
  untilLabel,
  expired,
  tn,
}: {
  slug: string;
  base: string;
  album: Album | null;
  sessionById: Map<string, AlbumSession>;
  isOrganizer: boolean;
  emptyTitle: string;
  untilLabel: string | null;
  expired: boolean;
  tn: ReturnType<typeof useT>["tn"];
}) {
  const { t } = useT();
  const photos = album?.photos ?? [];
  // Uploads from an album go straight into it; "all" and "hidden" upload to the whole event.
  const uploadSessionId = album?.session?.id;
  const canUpload = isOrganizer && !expired && album !== null && album.id !== HIDDEN_ALBUM;
  const lightboxPhotos = photos.map((photo) => ({
    id: photo.id,
    url: photo.url,
    caption: photo.caption,
    uploaderName: photo.uploaderName,
    detail: (photo.sessionId && sessionById.get(photo.sessionId)?.title) || undefined,
  }));
  const lightbox = usePhotoLightbox(lightboxPhotos);

  return (
    <>
      <header className="border-b border-tf-line bg-tf-surface">
        <div className="tf-container flex flex-col gap-3 py-5 min-[900px]:py-8">
          <Link href={base} className="tf-link -ml-1 self-start text-sm">
            <ArrowLeft className="size-4" aria-hidden /> {t("photos.backToAlbums")}
          </Link>
          <div className="flex flex-col gap-4 min-[900px]:flex-row min-[900px]:items-end min-[900px]:justify-between">
            <div className="space-y-1">
              <h1 className="text-[26px] leading-[32px] font-extrabold tracking-[-0.02em] min-[900px]:text-[40px] min-[900px]:leading-[46px]">{album?.title ?? t("photos.title")}</h1>
              <p className="text-sm text-tf-text-3 min-[900px]:text-[15px]" aria-live="polite">
                {album?.session && (
                  <>
                    <TimeRange start={album.session.start} end={album.session.end} />
                    {album.session.room && ` · ${album.session.room}`}
                    {" · "}
                  </>
                )}
                {tn("photos.inAlbum", photos.length)}
                {untilLabel && ` · ${expired ? t("photos.expiredBadge", { date: untilLabel }) : t("photos.availableUntil", { date: untilLabel })}`}
              </p>
              {album?.session && (
                <Link href={`/e/${slug}/sessions/${album.session.id}`} className="tf-link text-sm">
                  {t("photos.sessionDetails")}
                </Link>
              )}
            </div>
            {canUpload && (
              <div className="flex flex-wrap items-center gap-2 min-[900px]:gap-3">
                <Link
                  href={`/e/${encodeURIComponent(slug)}/admin/photos${uploadSessionId ? `?album=${encodeURIComponent(uploadSessionId)}` : ""}`}
                  className="tf-btn tf-btn--secondary"
                >
                  <ShieldCheck aria-hidden /> {t("top.photoControl")}
                </Link>
                <PhotoUpload slug={slug} sessionId={uploadSessionId} variant="gallery" />
              </div>
            )}
          </div>
        </div>
      </header>

      <div className={`tf-container py-6 min-[900px]:py-8 ${canUpload ? "pb-28 min-[900px]:pb-12" : ""}`}>
        {photos.length === 0 ? (
          <EmptyState headingLevel="h2" icon={<Camera className="size-10" />} title={emptyTitle}>
            {expired
              ? untilLabel
                ? t("photos.expiredText", { date: untilLabel })
                : t("photos.expiredTitle")
              : isOrganizer
                ? t("photos.noneOrganizer")
                : t("photos.noneAttendee")}
          </EmptyState>
        ) : (
          <div className="columns-2 gap-3 min-[900px]:columns-4 min-[900px]:gap-4">
            {photos.map((photo) => {
              const hidden = isHiddenPhoto(photo);
              return (
                <figure key={photo.id} className="relative mb-3 break-inside-avoid overflow-hidden rounded-[var(--radius-md)] border border-tf-line bg-tf-surface min-[900px]:mb-4">
                  {/* A click opens the viewer (cmd/ctrl-click still opens a new tab). Captions live in the viewer. */}
                  <a href={photo.url} target="_blank" rel="noopener" onClick={lightbox.onThumbClick(photo.id)} aria-haspopup="dialog" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.thumbUrl}
                      alt={photo.caption || t("photos.alt", { name: photo.uploaderName })}
                      loading="lazy"
                      className={`block min-h-40 w-full object-cover ${hidden ? "opacity-55" : ""}`}
                    />
                  </a>
                  {hidden && (
                    <Badge
                      variant="outline"
                      className="pointer-events-none absolute bottom-2 left-2 border-tf-warning-line bg-tf-warning-bg text-tf-warning-text font-semibold"
                    >
                      {t("photos.hiddenBadge")}
                    </Badge>
                  )}
                  {isOrganizer && (
                    <div className="absolute top-2 right-2 flex items-center gap-1.5">
                      <ModeratePhotoButton photoId={photo.id} hidden={hidden} />
                      <DeletePhotoButton photoId={photo.id} />
                    </div>
                  )}
                </figure>
              );
            })}
          </div>
        )}
      </div>
      <PhotoLightbox photos={lightboxPhotos} state={lightbox} />
    </>
  );
}
