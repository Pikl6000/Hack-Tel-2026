"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight, Download, XIcon } from "lucide-react";
import { useT } from "@/components/i18n";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export type LightboxPhoto = {
  id: string;
  url: string;
  caption?: string;
  uploaderName?: string;
  /** Extra line under the caption, e.g. the session title. */
  detail?: string;
};

const PARAM = "photo";

function urlWithPhoto(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set(PARAM, id);
  else url.searchParams.delete(PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * State for <PhotoLightbox>. The open photo is kept in `?photo=<id>`, so a photo link can be shared
 * and the browser / Android back button closes the viewer instead of leaving the page.
 */
export function usePhotoLightbox(photos: LightboxPhoto[]) {
  const [photoId, setPhotoId] = useState<string | null>(null);
  // True when this page pushed the `?photo=` history entry, so closing can go back instead.
  const pushed = useRef(false);
  const lastTrigger = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const sync = () => {
      const id = new URL(window.location.href).searchParams.get(PARAM);
      setPhotoId(id);
      if (!id) pushed.current = false;
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const index = photoId ? photos.findIndex((photo) => photo.id === photoId) : -1;

  const open = useCallback((id: string, trigger?: HTMLElement | null) => {
    lastTrigger.current = trigger ?? null;
    setPhotoId(id);
    window.history.pushState(null, "", urlWithPhoto(id));
    pushed.current = true;
  }, []);

  const show = useCallback(
    (next: number) => {
      const photo = photos[next];
      if (!photo) return;
      setPhotoId(photo.id);
      window.history.replaceState(null, "", urlWithPhoto(photo.id));
    },
    [photos],
  );

  const close = useCallback(() => {
    setPhotoId(null);
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", urlWithPhoto(null));
    }
  }, []);

  /** Click handler for a thumbnail link: opens the viewer, but keeps cmd/ctrl/middle click = new tab. */
  const onThumbClick = useCallback(
    (id: string) => (e: MouseEvent<HTMLElement>) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      open(id, e.currentTarget);
    },
    [open],
  );

  return { index: index >= 0 ? index : null, show, close, onThumbClick, lastTrigger };
}

/** Full-screen photo viewer in the same window: arrows, ←/→ keys, swipe, Esc to close. */
export function PhotoLightbox({ photos, state }: { photos: LightboxPhoto[]; state: ReturnType<typeof usePhotoLightbox> }) {
  const { t } = useT();
  const { index, show, close, lastTrigger } = state;
  const photo = index === null ? null : photos[index];
  const count = photos.length;
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  // Keep the last photo while the close animation runs.
  const [shown, setShown] = useState<LightboxPhoto | null>(photo);
  useEffect(() => {
    if (photo) setShown(photo);
  }, [photo]);

  const prev = index !== null && index > 0 ? index - 1 : null;
  const next = index !== null && index < count - 1 ? index + 1 : null;

  // Preload the neighbours so swiping feels instant.
  useEffect(() => {
    for (const i of [prev, next]) {
      if (i === null) continue;
      const img = new Image();
      img.src = photos[i].url;
    }
  }, [prev, next, photos]);

  // The popup covers the whole screen, so the Dialog overlay never gets the click: close on a click
  // on empty space ourselves. Clicks on the photo, buttons or text keep the viewer open.
  function closeOnEmptyClick(e: MouseEvent<HTMLElement>) {
    if (e.target === e.currentTarget) close();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowLeft" && prev !== null) {
      e.preventDefault();
      show(prev);
    } else if (e.key === "ArrowRight" && next !== null) {
      e.preventDefault();
      show(next);
    }
  }

  function onTouchStart(e: TouchEvent) {
    touchStart.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }

  function onTouchEnd(e: TouchEvent) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx > 0 && prev !== null) show(prev);
    if (dx < 0 && next !== null) show(next);
  }

  const view = photo ?? shown;
  const position = index === null ? "" : t("photos.position", { i: index + 1, n: count });
  const navButton =
    "absolute top-1/2 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/20 transition hover:bg-black/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:pointer-events-none disabled:opacity-0";

  return (
    <Dialog open={photo !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent
        showCloseButton={false}
        initialFocus={closeButton}
        finalFocus={lastTrigger}
        onKeyDown={onKeyDown}
        onClick={closeOnEmptyClick}
        className="top-0 left-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-black/95 p-0 text-white ring-0 sm:max-w-none"
      >
        <div className="flex min-h-14 items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top)]" onClick={closeOnEmptyClick}>
          <p className="text-sm font-semibold tabular-nums text-white/80" aria-live="polite">{position}</p>
          <div className="flex items-center gap-1">
            {view && (
              <a
                href={view.url}
                download
                className="flex size-11 items-center justify-center rounded-full text-white/85 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
                aria-label={t("photos.download")}
                title={t("photos.download")}
              >
                <Download className="size-5" aria-hidden />
              </a>
            )}
            <DialogClose
              ref={closeButton}
              className="flex size-11 items-center justify-center rounded-full text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              aria-label={t("photos.close")}
            >
              <XIcon className="size-6" aria-hidden />
            </DialogClose>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 min-[900px]:px-20" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onClick={closeOnEmptyClick}>
          {view && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={view.id}
              src={view.url}
              alt={view.caption || t("photos.alt", { name: view.uploaderName ?? "" })}
              className="max-h-full max-w-full object-contain select-none"
              draggable={false}
            />
          )}
          {count > 1 && (
            <>
              <button type="button" className={`${navButton} left-2 min-[900px]:left-5`} disabled={prev === null} onClick={() => prev !== null && show(prev)} aria-label={t("photos.prev")}>
                <ChevronLeft className="size-6" aria-hidden />
              </button>
              <button type="button" className={`${navButton} right-2 min-[900px]:right-5`} disabled={next === null} onClick={() => next !== null && show(next)} aria-label={t("photos.next")}>
                <ChevronRight className="size-6" aria-hidden />
              </button>
            </>
          )}
        </div>

        <div className="space-y-1 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-center min-[900px]:pb-6" onClick={closeOnEmptyClick}>
          <DialogTitle className="text-[15px] leading-5 font-semibold text-white">{view?.caption || t("photos.viewer")}</DialogTitle>
          <DialogDescription className="text-xs text-white/70">
            {[view?.uploaderName && t("photos.by", { name: view.uploaderName }), view?.detail].filter(Boolean).join(" · ")}
          </DialogDescription>
        </div>
      </DialogContent>
    </Dialog>
  );
}
