"use client";

import { useState } from "react";
import { useT } from "@/components/i18n";
import { Camera } from "lucide-react";
import { formatDate, type PhotoDto } from "@hacktel/shared";
import { DeletePhotoButton } from "@/components/delete-photo-button";
import { ModeratePhotoButton } from "@/components/moderate-photo-button";
import { PhotoUpload } from "@/components/photo-upload";
import { PhotoLightbox, usePhotoLightbox } from "@/components/photos/photo-lightbox";
import { EmptyState } from "@/components/tf/empty-state";
import { Badge } from "@/components/ui/badge";

const isHiddenPhoto = (photo: PhotoDto) => Boolean(photo.status && photo.status !== "published");

export function PhotosView({ slug, photos, sessions, isOrganizer, availableUntil, expired = false, timezone = "Europe/Bratislava" }: {
  slug: string;
  photos: PhotoDto[];
  sessions: { id: string; title: string }[];
  isOrganizer: boolean;
  availableUntil?: string;
  expired?: boolean;
  timezone?: string;
}) {
  const [filter, setFilter] = useState("all");
  const { t, tn, locale } = useT();
  const untilLabel = availableUntil ? formatDate(availableUntil, timezone, locale) : null;
  const hasSessionPhotos = photos.some((photo) => photo.sessionId);
  const hiddenCount = isOrganizer ? photos.filter(isHiddenPhoto).length : 0;
  const hasFilterBar = hasSessionPhotos || hiddenCount > 0;
  // If the chosen filter disappears (e.g. last hidden or session photo changed), fall back to "all".
  const activeFilter =
    (filter === "hidden" && hiddenCount === 0) || ((filter === "sessions" || filter === "event") && !hasSessionPhotos)
      ? "all"
      : filter;
  const visible = photos.filter((photo) => {
    if (activeFilter === "hidden") return isHiddenPhoto(photo);
    if (activeFilter === "sessions") return !!photo.sessionId;
    if (activeFilter === "event") return !photo.sessionId;
    return true;
  });
  const filters = [
    { id: "all", label: t("photos.all") },
    ...(hasSessionPhotos
      ? [
          { id: "sessions", label: t("photos.sessions") },
          { id: "event", label: t("photos.event") },
        ]
      : []),
    ...(hiddenCount > 0 ? [{ id: "hidden", label: `${t("photos.hidden")} (${hiddenCount})` }] : []),
  ];
  const lightboxPhotos = visible.map((photo) => ({
    id: photo.id,
    url: photo.url,
    caption: photo.caption,
    uploaderName: photo.uploaderName,
    detail: sessions.find(({ id }) => id === photo.sessionId)?.title,
  }));
  const lightbox = usePhotoLightbox(lightboxPhotos);

  return (
    <>
      <header className="border-b border-tf-line bg-tf-surface">
        <div className="tf-container flex flex-col gap-4 py-5 min-[900px]:flex-row min-[900px]:items-end min-[900px]:justify-between min-[900px]:py-8">
          <div className="space-y-1">
            <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.03em] min-[900px]:text-[48px] min-[900px]:leading-[52px]">{t("photos.title")}</h1>
            <p className="text-sm text-tf-text-3 min-[900px]:text-[15px]" aria-live="polite">
              {expired && untilLabel
                ? t("photos.expiredBadge", { date: untilLabel })
                : `${tn("photos.count", visible.length)}${untilLabel ? ` · ${t("photos.availableUntil", { date: untilLabel })}` : ""}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {hasFilterBar && (
              <div className="tf-seg w-full min-[900px]:w-auto" role="group" aria-label={t("photos.filter")}>
                {filters.map(({ id, label }) => <button key={id} type="button" aria-pressed={activeFilter === id} onClick={() => setFilter(id)} className="px-2 min-[900px]:px-4">{label}</button>)}
              </div>
            )}
            {isOrganizer && !expired && <PhotoUpload slug={slug} variant="gallery" />}
          </div>
        </div>
      </header>

      <div className={`tf-container py-6 min-[900px]:py-8 ${isOrganizer ? "pb-28 min-[900px]:pb-12" : ""}`}>
        {visible.length === 0 ? (
          <EmptyState
            headingLevel="h2"
            icon={<Camera className="size-10" />}
            title={expired ? t("photos.expiredTitle") : photos.length === 0 ? t("photos.none") : t("photos.noneInView")}
          >
            {expired
              ? untilLabel
                ? t("photos.expiredText", { date: untilLabel })
                : t("photos.expiredTitle")
              : photos.length === 0
                ? isOrganizer
                  ? t("photos.noneOrganizer")
                  : t("photos.noneAttendee")
                : t("photos.noneFilter")}
          </EmptyState>
        ) : (
          <div className="columns-2 gap-3 min-[900px]:columns-4 min-[900px]:gap-4">
            {visible.map((photo) => {
              const session = sessions.find(({ id }) => id === photo.sessionId);
              const hidden = isHiddenPhoto(photo);
              return (
                <figure key={photo.id} className="relative mb-3 break-inside-avoid overflow-hidden rounded-[var(--radius-md)] border border-tf-line bg-tf-surface min-[900px]:mb-4">
                  {/* Thumbnail in the grid; a click opens the viewer (cmd/ctrl-click still opens a new tab). */}
                  <a href={photo.url} target="_blank" rel="noopener" onClick={lightbox.onThumbClick(photo.id)} aria-haspopup="dialog" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.thumbUrl}
                      alt={photo.caption || t("photos.alt", { name: photo.uploaderName })}
                      loading="lazy"
                      className={`block min-h-56 w-full object-cover ${hidden ? "opacity-55" : ""}`}
                    />
                  </a>
                  {hidden && (
                    <Badge
                      variant="outline"
                      className="pointer-events-none absolute top-2 left-2 border-tf-warning-line bg-tf-warning-bg text-tf-warning-text font-semibold"
                    >
                      {t("photos.hiddenBadge")}
                    </Badge>
                  )}
                  <figcaption data-theme="dark" className="pointer-events-none absolute inset-x-0 bottom-0 space-y-1 bg-[linear-gradient(transparent,color-mix(in_srgb,var(--bg)_82%,transparent)_45%,var(--bg))] px-3 pt-10 pb-3 text-tf-text">
                    {photo.caption && <p className="line-clamp-2 text-[13px] leading-[18px] font-semibold min-[900px]:text-[15px] min-[900px]:leading-5">{photo.caption}</p>}
                    <p className="text-xs text-tf-text-3">{t("photos.by", { name: photo.uploaderName })}</p>
                    {session && <p className="line-clamp-2 text-xs text-tf-text-2">{session.title}</p>}
                  </figcaption>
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
