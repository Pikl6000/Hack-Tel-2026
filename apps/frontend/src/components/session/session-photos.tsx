"use client";

import type { PhotoDto } from "@hacktel/shared";
import { useT } from "@/components/i18n";
import { DeletePhotoButton } from "@/components/delete-photo-button";
import { PhotoLightbox, usePhotoLightbox } from "@/components/photos/photo-lightbox";
import styles from "./session-page.module.css";

/** Photo grid on the session detail page; a click opens the photo in the viewer. */
export function SessionPhotos({ photos, sessionTitle, isOrganizer }: { photos: PhotoDto[]; sessionTitle: string; isOrganizer: boolean }) {
  const { t } = useT();
  const lightboxPhotos = photos.map((p) => ({ id: p.id, url: p.url, caption: p.caption, uploaderName: p.uploaderName, detail: sessionTitle }));
  const lightbox = usePhotoLightbox(lightboxPhotos);

  return (
    <>
      <div className={styles.photos}>
        {photos.map((p) => (
          <figure key={p.id} className={styles.photo}>
            <a href={p.url} target="_blank" rel="noopener" onClick={lightbox.onThumbClick(p.id)} aria-haspopup="dialog" className="block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.thumbUrl} alt={p.caption ?? t("photos.alt", { name: p.uploaderName })} loading="lazy" />
            </a>
            <figcaption>{p.caption && <p className="font-semibold">{p.caption}</p>}<p>{t("photos.by", { name: p.uploaderName })}</p></figcaption>
            {isOrganizer && <DeletePhotoButton photoId={p.id} className="absolute top-1.5 right-1.5" />}
          </figure>
        ))}
      </div>
      <PhotoLightbox photos={lightboxPhotos} state={lightbox} />
    </>
  );
}
