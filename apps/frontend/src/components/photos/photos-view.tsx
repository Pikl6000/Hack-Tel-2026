"use client";

import { useState } from "react";
import { useT } from "@/components/i18n";
import { Camera } from "lucide-react";
import type { PhotoDto } from "@hacktel/shared";
import { DeletePhotoButton } from "@/components/delete-photo-button";
import { PhotoUpload } from "@/components/photo-upload";
import { EmptyState } from "@/components/tf/empty-state";

export function PhotosView({ slug, photos, sessions, isOrganizer }: {
  slug: string;
  photos: PhotoDto[];
  sessions: { id: string; title: string }[];
  isOrganizer: boolean;
}) {
  const [filter, setFilter] = useState("all");
  const { t, tn } = useT();
  const hasSessionPhotos = photos.some((photo) => photo.sessionId);
  // If the last session photo is deleted the filter disappears, so fall back to "all".
  const activeFilter = hasSessionPhotos ? filter : "all";
  const visible = photos.filter((photo) => activeFilter === "all" || (activeFilter === "sessions" ? !!photo.sessionId : !photo.sessionId));
  const filters = [{ id: "all", label: t("photos.all") }, { id: "sessions", label: t("photos.sessions") }, { id: "event", label: t("photos.event") }];

  return (
    <>
      <header className="border-b border-tf-line bg-tf-surface">
        <div className="tf-container flex flex-col gap-4 py-5 min-[900px]:flex-row min-[900px]:items-end min-[900px]:justify-between min-[900px]:py-8">
          <div className="space-y-1">
            <h1 className="text-[32px] leading-[38px] font-extrabold tracking-[-0.03em] min-[900px]:text-[48px] min-[900px]:leading-[52px]">{t("photos.title")}</h1>
            <p className="text-sm text-tf-text-3 min-[900px]:text-[15px]" aria-live="polite">{tn("photos.count", visible.length)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {hasSessionPhotos && (
              <div className="tf-seg w-full min-[900px]:w-auto" role="group" aria-label={t("photos.filter")}>
                {filters.map(({ id, label }) => <button key={id} type="button" aria-pressed={activeFilter === id} onClick={() => setFilter(id)} className="px-2 min-[900px]:px-4">{label}</button>)}
              </div>
            )}
            {isOrganizer && <PhotoUpload slug={slug} variant="gallery" />}
          </div>
        </div>
      </header>

      <div className={`tf-container py-6 min-[900px]:py-8 ${isOrganizer ? "pb-28 min-[900px]:pb-12" : ""}`}>
        {visible.length === 0 ? (
          <EmptyState headingLevel="h2" icon={<Camera className="size-10" />} title={photos.length === 0 ? t("photos.none") : t("photos.noneInView")}>
            {photos.length === 0 ? isOrganizer ? t("photos.noneOrganizer") : t("photos.noneAttendee") : t("photos.noneFilter")}
          </EmptyState>
        ) : (
          <div className="columns-2 gap-3 min-[900px]:columns-4 min-[900px]:gap-4">
            {visible.map((photo) => {
              const session = sessions.find(({ id }) => id === photo.sessionId);
              return (
                <figure key={photo.id} className="relative mb-3 break-inside-avoid overflow-hidden rounded-[var(--radius-md)] border border-tf-line bg-tf-surface min-[900px]:mb-4">
                  {/* Thumbnail in the grid; the link opens the full-size photo. */}
                  <a href={photo.url} target="_blank" rel="noopener" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.thumbUrl} alt={photo.caption || t("photos.alt", { name: photo.uploaderName })} loading="lazy" className="block min-h-56 w-full object-cover" />
                  </a>
                  <figcaption data-theme="dark" className="pointer-events-none absolute inset-x-0 bottom-0 space-y-1 bg-[linear-gradient(transparent,color-mix(in_srgb,var(--bg)_82%,transparent)_45%,var(--bg))] px-3 pt-10 pb-3 text-tf-text">
                    {photo.caption && <p className="line-clamp-2 text-[13px] leading-[18px] font-semibold min-[900px]:text-[15px] min-[900px]:leading-5">{photo.caption}</p>}
                    <p className="text-xs text-tf-text-3">{t("photos.by", { name: photo.uploaderName })}</p>
                    {session && <p className="line-clamp-2 text-xs text-tf-text-2">{session.title}</p>}
                  </figcaption>
                  {isOrganizer && <DeletePhotoButton photoId={photo.id} className="absolute top-2 right-2" />}
                </figure>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
