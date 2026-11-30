"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, CloudDownload, ImagePlus, Images, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { formatTime, type PhotoCheckRun, type PhotoCheckSettingsResponse, type PhotoImport, type PhotoMarkerDto, type PhotoReviewResponse } from "@hacktel/shared";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { PhotoLightbox, usePhotoLightbox } from "@/components/photos/photo-lightbox";

type ReviewPhoto = PhotoReviewResponse["photos"][number];
type AlbumSession = { id: string; title: string; start: string; room?: string };
const EVENT_ALBUM = "event";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  return body as T;
}

/** Why files of an import were skipped (#151), e.g. "14 already imported · 3 not JPEG, PNG or WebP". */
function skippedSummary(imp: PhotoImport): string {
  const parts = [
    imp.photosSkippedExisting ? `${imp.photosSkippedExisting} already imported` : "",
    imp.photosSkippedUnsupported ? `${imp.photosSkippedUnsupported} unsupported format or unreadable (e.g. HEIC)` : "",
    imp.photosSkippedTooLarge ? `${imp.photosSkippedTooLarge} larger than 10 MB` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

function announceImport(imp: PhotoImport) {
  if (imp.status === "failed") {
    toast.error(imp.error ?? "The import failed");
    return;
  }
  const skipped = skippedSummary(imp);
  const description = skipped ? `Skipped: ${skipped}` : undefined;
  if (imp.photosImported === 0) {
    toast.info(imp.photosFound === 0 ? "No photos found in the folder" : "No new photos imported", { description });
  } else {
    const plural = imp.photosImported === 1 ? "photo" : "photos";
    toast.success(`${imp.photosImported} ${plural} imported${imp.photosFlagged ? `, ${imp.photosFlagged} held for review` : ""}`, { description });
  }
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/**
 * "Additional photo control" (#89, docs/PHOTO_CHECK.md): the switch, the sticker
 * photo, the folder import with progress and the review queue, on one page.
 */
export function PhotoControl({
  slug,
  timezone,
  sessions,
  initialAlbum = EVENT_ALBUM,
  initialSettings,
  initialReview,
  initialImport,
  initialSourceUrl,
  demoLocalFolder,
}: {
  slug: string;
  timezone: string;
  sessions: AlbumSession[];
  initialAlbum?: string;
  initialSettings: PhotoCheckSettingsResponse;
  initialReview: ReviewPhoto[];
  initialImport: PhotoImport | null;
  initialSourceUrl: string;
  demoLocalFolder?: string;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialSettings.enabled);
  const [markers, setMarkers] = useState(initialSettings.markers);
  const [review, setReview] = useState(initialReview);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const base = `/api/events/${encodeURIComponent(slug)}`;

  useEffect(() => {
    setEnabled(initialSettings.enabled);
    setMarkers(initialSettings.markers);
  }, [initialSettings]);

  useEffect(() => {
    setReview(initialReview);
  }, [initialReview]);

  useEffect(() => () => {
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
  }, []);

  const reloadReview = useCallback(async () => {
    const r = await call<PhotoReviewResponse>(`${base}/photos/review`);
    setReview(r.photos);
  }, [base]);

  const handleImportFinished = useCallback(async () => {
    await reloadReview().catch(() => {});
    router.refresh();
  }, [reloadReview, router]);

  async function toggle(next: boolean) {
    setEnabled(next);
    try {
      const s = await call<PhotoCheckSettingsResponse>(`${base}/photo-check`, jsonInit("PUT", { enabled: next }));
      setMarkers(s.markers);
      toast.success(next ? "Additional photo control is on" : "Additional photo control is off");
    } catch (e) {
      setEnabled(!next);
      toast.error(e instanceof Error ? e.message : "Could not save the setting");
    }
  }

  const activeMarkers = markers.filter((m) => m.active);

  return (
    <div className="flex flex-col gap-6">
      <section className="tf-card flex flex-col gap-4 p-6" aria-labelledby="control-title">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="control-title" className="flex items-center gap-2 text-xl leading-[26px] font-bold">
              <ShieldCheck aria-hidden className="size-5 text-tf-accent-text" /> Additional photo control
            </h2>
            <p className="text-sm text-tf-text-2">
              {enabled
                ? "New photos (imports and uploads) are checked for the sticker before they are published."
                : "Photos are published right away, without a check."}
            </p>
          </div>
          <Switch checked={enabled} onCheckedChange={toggle} aria-label="Additional photo control" className="mt-1 scale-125" />
        </div>

        {enabled && (
          <MarkerSection
            base={base}
            markers={markers}
            onChange={setMarkers}
            onUploaded={async () => {
              // Photos that waited for a sticker photo can be checked now.
              if (review.some((p) => p.status === "pending_check")) {
                await call<PhotoCheckRun>(`${base}/photo-checks`, { method: "POST" }).catch(() => null);
                toast.info("Checking the photos that were waiting…");
                if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
                reloadTimerRef.current = setTimeout(() => {
                  reloadTimerRef.current = null;
                  void reloadReview().catch(() => {});
                }, 4000);
              }
            }}
          />
        )}
        {enabled && activeMarkers.length === 0 && (
          <p className="rounded-[12px] border border-[var(--warning-line)] bg-[var(--warning-bg)] p-3 text-sm text-tf-warning-text" role="status">
            No sticker photo yet. You can add it now or later: the first photo upload or import will ask for it.
          </p>
        )}
      </section>

      <ImportSection
        slug={slug}
        base={base}
        timezone={timezone}
        sessions={sessions}
        initialAlbum={initialAlbum}
        initialImport={initialImport}
        initialSourceUrl={initialSourceUrl}
        demoLocalFolder={demoLocalFolder}
        checkOn={enabled}
        onFinished={handleImportFinished}
      />

      <ReviewSection base={base} photos={review} timezone={timezone} onChanged={reloadReview} />
    </div>
  );
}

/* ---------- sticker photo ---------- */

function MarkerSection({
  base,
  markers,
  onChange,
  onUploaded,
}: {
  base: string;
  markers: PhotoMarkerDto[];
  onChange: (m: PhotoMarkerDto[]) => void;
  onUploaded: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("label", "NO PHOTO sticker");
      const { marker } = await call<{ marker: PhotoMarkerDto }>(`${base}/photo-markers`, { method: "POST", body: form });
      onChange([...markers, marker]);
      toast.success("Sticker photo saved");
      onUploaded();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function setActive(m: PhotoMarkerDto, active: boolean) {
    try {
      const { marker } = await call<{ marker: PhotoMarkerDto }>(`/api/photo-markers/${m.id}`, jsonInit("PATCH", { active }));
      onChange(markers.map((x) => (x.id === marker.id ? marker : x)));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    }
  }

  return (
    <div className="flex flex-col gap-3 border-t border-tf-line pt-4">
      <h3 className="tf-overline">Sticker photo</h3>
      <div className="flex flex-wrap gap-3">
        {markers.map((m) => (
          <figure key={m.id} className={`flex w-[148px] flex-col gap-2 rounded-[12px] border border-tf-line p-2 ${m.active ? "" : "opacity-50"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.url} alt={m.label} className="aspect-square w-full rounded-[8px] object-cover" />
            <figcaption className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-semibold">{m.active ? "In use" : "Not used"}</span>
              <Switch size="sm" checked={m.active} onCheckedChange={(v) => setActive(m, v)} aria-label={`Use sticker photo ${m.label}`} />
            </figcaption>
          </figure>
        ))}
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          aria-busy={busy}
          className="flex aspect-square w-[148px] flex-col items-center justify-center gap-2 rounded-[12px] border-2 border-dashed border-tf-line-strong p-3 text-center text-sm font-semibold text-tf-text-2 hover:border-tf-accent-text hover:text-tf-accent-text"
        >
          <ImagePlus aria-hidden className="size-7" />
          {busy ? "Uploading…" : markers.length ? "Add another angle" : "Upload sticker photo"}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-label="Choose a photo of the sticker"
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
        />
      </div>
      <p className="text-xs text-tf-text-3">A clear, close photo of the sticker works best. Add a second one taken at an angle if the sticker is often seen from the side.</p>
    </div>
  );
}

/* ---------- import from a folder ---------- */

function ImportSection({
  slug,
  base,
  timezone,
  sessions,
  initialAlbum,
  initialImport,
  initialSourceUrl,
  demoLocalFolder,
  checkOn,
  onFinished,
}: {
  slug: string;
  base: string;
  timezone: string;
  sessions: AlbumSession[];
  initialAlbum: string;
  initialImport: PhotoImport | null;
  initialSourceUrl: string;
  demoLocalFolder?: string;
  checkOn: boolean;
  onFinished: () => Promise<void>;
}) {
  const linkId = useId();
  const albumId = useId();
  const [album, setAlbum] = useState(initialAlbum);
  const [sourceUrl, setSourceUrl] = useState(initialSourceUrl);
  const [imp, setImp] = useState<PhotoImport | null>(initialImport);
  const [starting, setStarting] = useState(false);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;
  const running = imp?.status === "running";
  const runningId = running ? imp.id : null;
  const orderedSessions = [...sessions].sort((a, b) => a.start.localeCompare(b.start));
  const selectedSession = orderedSessions.find((s) => s.id === album);
  const sessionLabel = (s: AlbumSession) => `${formatTime(s.start, timezone)} · ${s.title}`;

  useEffect(() => {
    setImp(initialImport);
  }, [initialImport]);

  // Announce the end of an import once, whoever saw it first: the poller below, or a
  // router.refresh() after the SSE "photos" event (LiveUpdates) that replaces
  // initialImport with the finished import and stops the poller (#151).
  const seenRunningRef = useRef(new Set<string>());
  const announcedRef = useRef(new Set<string>());
  const impRef = useRef(imp);
  const announceOnce = useCallback((finished: PhotoImport) => {
    if (!seenRunningRef.current.has(finished.id) || announcedRef.current.has(finished.id)) return;
    announcedRef.current.add(finished.id);
    announceImport(finished);
    void onFinishedRef.current();
  }, []);
  useEffect(() => {
    impRef.current = imp;
    if (!imp) return;
    if (imp.status === "running") seenRunningRef.current.add(imp.id);
    else announceOnce(imp);
  }, [imp, announceOnce]);

  useEffect(() => {
    if (!runningId) return;
    let cancelled = false;
    let polling = false;
    const timer = setInterval(async () => {
      if (cancelled || polling) return;
      polling = true;
      try {
        const { import: next } = await call<{ import: PhotoImport }>(`${base}/photo-imports/${runningId}`);
        if (cancelled) return;
        if (next.status !== "running") clearInterval(timer);
        setImp(next);
      } catch {
        /* keep polling */
      } finally {
        polling = false;
      }
    }, 1500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [runningId, base]);

  async function start() {
    setStarting(true);
    try {
      const { import: next } = await call<{ import: PhotoImport }>(
        `${base}/photo-imports`,
        jsonInit("POST", {
          sourceUrl: sourceUrl.trim() || undefined,
          sessionId: album === EVENT_ALBUM ? undefined : album,
        }),
      );
      seenRunningRef.current.add(next.id);
      // The SSE refresh may already have shown this import as finished: keep that, and announce it.
      const current = impRef.current;
      if (current?.id === next.id && current.status !== "running") announceOnce(current);
      else setImp(next);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The import could not start");
    } finally {
      setStarting(false);
    }
  }

  const busy = running || starting;
  const found = imp?.photosFound ?? 0;
  const imported = imp?.photosImported ?? 0;
  const checked = imp?.photosChecked ?? 0;
  const skipped = (imp?.photosSkippedExisting ?? 0) + (imp?.photosSkippedUnsupported ?? 0) + (imp?.photosSkippedTooLarge ?? 0);
  // Download is the first half of the bar, the AI check the second (when the control is on).
  // Skipped files are done in both halves: they are neither downloaded nor checked.
  const progress =
    !imp || found === 0
      ? 0
      : Math.min(100, checkOn ? Math.round(((imported + checked + 2 * skipped) / (2 * found)) * 100) : Math.round(((imported + skipped) / found) * 100));

  return (
    <section className="tf-card flex flex-col gap-4 p-6" aria-labelledby="import-title">
      <div className="flex flex-col gap-1">
        <h2 id="import-title" className="flex items-center gap-2 text-xl leading-[26px] font-bold">
          <CloudDownload aria-hidden className="size-5 text-tf-accent-text" /> Import photos from a folder
        </h2>
        <p className="text-sm text-tf-text-2">
          Paste a Google Drive folder shared as &ldquo;Anyone with the link&rdquo;. Photos already imported are skipped.
          {checkOn ? " Each new photo is checked for the sticker." : ""}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={albumId} className="text-sm font-bold text-tf-text">
          Target album
        </Label>
        <div className="flex flex-wrap items-center gap-3">
          <Select value={album} onValueChange={(value) => value && setAlbum(value)} disabled={busy}>
            <SelectTrigger id={albumId} className="h-11 w-full max-w-xl rounded-[12px] border-tf-line-strong bg-tf-surface px-3.5 text-sm font-semibold">
              <SelectValue placeholder="Choose an album">{selectedSession ? sessionLabel(selectedSession) : "Whole event"}</SelectValue>
            </SelectTrigger>
            <SelectContent className="max-h-80">
              <SelectItem value={EVENT_ALBUM}>
                <span className="flex flex-col py-0.5">
                  <span className="font-semibold">Whole event</span>
                  <span className="text-xs text-tf-text-3">Moments not tied to a session</span>
                </span>
              </SelectItem>
              {orderedSessions.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  <span className="flex flex-col py-0.5">
                    <span className="font-semibold">{s.title}</span>
                    <span className="text-xs text-tf-text-3 tabular-nums">
                      {formatTime(s.start, timezone)}
                      {s.room ? ` · ${s.room}` : ""}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Link href={`/e/${encodeURIComponent(slug)}/gallery?album=${encodeURIComponent(album)}`} className="tf-link text-sm">
            <Images className="mr-1 size-4" aria-hidden /> Open album
          </Link>
        </div>
      </div>
      <div className="flex flex-col gap-2 min-[700px]:flex-row">
        <label htmlFor={linkId} className="sr-only">Folder link</label>
        <Input
          id={linkId}
          value={sourceUrl}
          onChange={(e) => setSourceUrl(e.target.value)}
          placeholder="https://drive.google.com/drive/folders/…"
          className="min-h-11 flex-1"
          disabled={busy}
        />
        <button type="button" className="tf-btn tf-btn--primary" onClick={start} disabled={busy || !sourceUrl.trim()} aria-busy={busy}>
          <CloudDownload aria-hidden /> {busy ? "Importing…" : "Import photos"}
        </button>
      </div>
      {demoLocalFolder && (
        <p className="text-xs text-tf-text-3">
          Demo without Google: <button type="button" className="tf-link min-h-0 text-xs" disabled={busy} onClick={() => setSourceUrl(demoLocalFolder)}>{demoLocalFolder}</button>
        </p>
      )}
      {imp && (
        <div className="flex flex-col gap-2" role="status" aria-live="polite">
          <Progress value={imp.status === "running" ? progress : 100} aria-label="Import progress" />
          <p className="text-sm text-tf-text-2 tabular-nums">
            {imp.status === "running" ? "Importing · " : imp.status === "failed" ? "Failed · " : "Last import · "}
            {found} found · {imported} imported{checkOn || checked ? ` · ${checked} checked` : ""} · {imp.photosFlagged} held for review
            {imp.error ? ` · ${imp.error}` : ""}
          </p>
          {skippedSummary(imp) && <p className="text-sm text-tf-text-3 tabular-nums">Skipped: {skippedSummary(imp)}</p>}
        </div>
      )}
    </section>
  );
}

/* ---------- review queue ---------- */

function ReviewSection({
  base,
  photos,
  timezone,
  onChanged,
}: {
  base: string;
  photos: ReviewPhoto[];
  timezone: string;
  onChanged: () => Promise<void>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const checkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = photos.filter((p) => p.status === "pending_check").length;
  const lightboxPhotos = photos.map((p) => ({ id: p.id, url: p.url, caption: p.caption, uploaderName: p.uploaderName }));
  const lightbox = usePhotoLightbox(lightboxPhotos);

  useEffect(() => () => {
    if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
  }, []);

  async function act(photo: ReviewPhoto, action: "keep" | "delete" | "recheck") {
    setBusy(photo.id);
    try {
      if (action === "recheck") {
        const r = await call<{ photo: ReviewPhoto; error?: string }>(`/api/photos/${photo.id}/recheck`, { method: "POST" });
        if (r.error) toast.error(r.error);
        else toast.success(r.photo.status === "flagged" ? "Sticker found, still held for review" : "No sticker found, photo published");
      } else {
        await call(`/api/photos/${photo.id}/review`, jsonInit("POST", { decision: action }));
        toast.success(action === "keep" ? "Photo published" : "Photo deleted");
      }
      await onChanged();
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  async function checkAll() {
    try {
      await call<PhotoCheckRun>(`${base}/photo-checks`, { method: "POST" });
      toast.info("Checking the waiting photos…");
      if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
      checkTimerRef.current = setTimeout(() => {
        checkTimerRef.current = null;
        void onChanged().catch(() => {});
      }, 4000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start the check");
    }
  }

  return (
    <section className="tf-card flex flex-col gap-4 p-6" aria-labelledby="review-title">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="review-title" className="text-xl leading-[26px] font-bold">
          Review queue <span className="text-tf-text-3 tabular-nums">· {photos.length}</span>
        </h2>
        {pending > 0 && (
          <button type="button" className="tf-btn tf-btn--secondary" onClick={checkAll}>
            <RefreshCw aria-hidden /> Check {pending} waiting
          </button>
        )}
      </div>
      {photos.length === 0 ? (
        <p className="text-sm text-tf-text-2">Nothing to review. Photos with the sticker and unchecked photos appear here, hidden from guests.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[1000px]:grid-cols-3">
          {photos.map((p) => {
            const flagged = p.status === "flagged";
            return (
              <li key={p.id} className="flex flex-col overflow-hidden rounded-[var(--radius-md)] border border-tf-line bg-tf-surface">
                <a href={p.url} target="_blank" rel="noopener" onClick={lightbox.onThumbClick(p.id)} aria-haspopup="dialog" className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.thumbUrl ?? p.url} alt={p.caption || "Photo waiting for review"} loading="lazy" className="block aspect-[4/3] w-full object-cover" />
                </a>
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`tf-badge ${flagged ? "tf-badge--wait" : "tf-badge--outline"}`}>
                      {flagged ? `Sticker found · ${Math.round((p.markerConfidence ?? 0) * 100)} %` : "Not checked yet"}
                    </span>
                    <span className="text-xs text-tf-text-3">
                      {new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(new Date(p.createdAt))}
                      {p.source && p.source !== "upload" ? " · imported" : ""}
                    </span>
                  </div>
                  {p.caption && <p className="line-clamp-2 text-sm">{p.caption}</p>}
                  <div className="mt-auto flex flex-wrap gap-2">
                    <button type="button" className="tf-btn tf-btn--secondary flex-1" disabled={busy === p.id} onClick={() => act(p, "keep")}>
                      <Check aria-hidden /> Publish
                    </button>
                    <button type="button" className="tf-btn tf-btn--ghost flex-1" disabled={busy === p.id} onClick={() => act(p, "delete")}>
                      <Trash2 aria-hidden /> Delete
                    </button>
                    {!flagged && (
                      <button type="button" className="tf-btn tf-btn--quiet w-full" disabled={busy === p.id} onClick={() => act(p, "recheck")}>
                        <RefreshCw aria-hidden /> Check again
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <PhotoLightbox photos={lightboxPhotos} state={lightbox} />
    </section>
  );
}
