"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  ImageUp,
  Info,
  Keyboard,
  QrCode,
  Users,
} from "lucide-react";
import type { OrganizerCheckInResponse, SessionWithStats } from "@hacktel/shared";
import { TimeRange, useTz } from "@/components/tz";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { decodeQrFromFile, decodeQrFromVideo, validateTicketForEvent } from "@/lib/qr-scanner";
import { cn } from "@/lib/utils";

type Props = {
  slug: string;
  eventName: string;
  sessions: SessionWithStats[];
  roomNames: Record<string, string>;
  initialSessionId?: string;
  nowIso: string;
};

type ScanRecord = {
  id: string;
  attendeeName: string;
  attendeeEmail: string;
  company?: string;
  isExternal: boolean;
  sessionId: string;
  sessionTitle: string;
  alreadyCheckedIn: boolean;
  checkedInCount: number;
  scannedAt: string;
};

type ScanStatus =
  | { kind: "success"; record: ScanRecord }
  | { kind: "error"; message: string };

export function OrganizerScanner({
  slug,
  eventName,
  sessions,
  roomNames,
  initialSessionId,
  nowIso,
}: Props) {
  const router = useRouter();
  const { tz } = useTz();
  const sessionSelectId = useId();
  const manualInputId = useId();
  const fileInputId = useId();

  const defaultSessionId = useMemo(() => {
    if (initialSessionId && sessions.some((s) => s.id === initialSessionId)) {
      return initialSessionId;
    }
    const nowMs = Date.parse(nowIso);
    const live = sessions.find((s) => nowMs >= Date.parse(s.start) && nowMs < Date.parse(s.end));
    if (live) return live.id;
    const breakout = sessions.find((s) => !s.plenary);
    return breakout?.id ?? sessions[0]?.id ?? "";
  }, [initialSessionId, nowIso, sessions]);

  const [selectedSessionId, setSelectedSessionId] = useState(defaultSessionId);
  const [checkedInOverrides, setCheckedInOverrides] = useState<Record<string, number>>({});
  useEffect(() => {
    setCheckedInOverrides({});
  }, [sessions]);
  const [manualValue, setManualValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [status, setStatus] = useState<ScanStatus | null>(null);
  const [history, setHistory] = useState<ScanRecord[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const decodingRef = useRef(false);
  const lastFrameAtRef = useRef(0);
  const lastSubmittedRef = useRef<{ sessionId: string; ticket: string; at: number } | null>(null);
  const busyRef = useRef(false);
  busyRef.current = busy;

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? sessions[0],
    [selectedSessionId, sessions],
  );

  const selectedCheckedIn = selectedSession
    ? (checkedInOverrides[selectedSession.id] ?? selectedSession.stats.checkedIn)
    : 0;

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const submitTicket = useCallback(
    async (rawInput: string, source: "camera" | "image" | "manual") => {
      if (!selectedSession) {
        setStatus({ kind: "error", message: "No session selected." });
        return;
      }

      const validated = validateTicketForEvent(rawInput, slug);
      if (!validated.ok) {
        setStatus({ kind: "error", message: validated.error });
        if (source === "manual") toast.error(validated.error);
        return;
      }

      const now = Date.now();
      if (
        source === "camera" &&
        lastSubmittedRef.current &&
        lastSubmittedRef.current.sessionId === selectedSession.id &&
        lastSubmittedRef.current.ticket.toLowerCase() === validated.ticket.toLowerCase() &&
        now - lastSubmittedRef.current.at < 3500
      ) {
        return;
      }
      lastSubmittedRef.current = { sessionId: selectedSession.id, ticket: validated.ticket, at: now };

      setBusy(true);
      try {
        const res = await fetch(`/api/sessions/${encodeURIComponent(selectedSession.id)}/checkin/attendee`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ticket: validated.ticket }),
        });
        const body = (await res.json().catch(() => ({}))) as Partial<OrganizerCheckInResponse> & { error?: string };
        if (!res.ok || !body.attendee || !body.session) {
          const msg = body.error ?? `Check-in failed (${res.status})`;
          setStatus({ kind: "error", message: msg });
          toast.error(msg);
          return;
        }

        const record: ScanRecord = {
          id: `${body.attendee.id}-${Date.now()}`,
          attendeeName: body.attendee.name,
          attendeeEmail: body.attendee.email,
          company: body.attendee.company,
          isExternal: body.attendee.isExternal,
          sessionId: body.session.id,
          sessionTitle: body.session.title,
          alreadyCheckedIn: Boolean(body.alreadyCheckedIn),
          checkedInCount: body.session.stats.checkedIn,
          scannedAt: new Date().toISOString(),
        };

        setCheckedInOverrides((prev) => ({
          ...prev,
          [body.session!.id]: body.session!.stats.checkedIn,
        }));
        setStatus({ kind: "success", record });
        setHistory((prev) => [record, ...prev].slice(0, 12));

        if (record.alreadyCheckedIn) {
          toast(`${record.attendeeName} is already checked in`);
        } else {
          toast.success(`Checked in ${record.attendeeName}`);
        }
        if (source === "manual") {
          setManualValue("");
        }
        router.refresh();
      } catch {
        const msg = "Network error while checking in attendee.";
        setStatus({ kind: "error", message: msg });
        toast.error(msg);
      } finally {
        setBusy(false);
      }
    },
    [router, selectedSession, slug],
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access requires HTTPS (or localhost) and a supported browser. Use photo upload or manual entry below.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch (err) {
      const message =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access or use photo upload / manual entry below."
          : "Could not start the camera. Check permissions or use photo upload / manual entry below.";
      setCameraError(message);
      stopCamera();
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!cameraActive) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;

    video.srcObject = stream;
    void video.play().catch(() => {
      // Some browsers reject autoplay without user gesture; playsInline + muted handles most cases.
    });

    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
    }
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    let cancelled = false;

    const loop = (ts: number) => {
      if (cancelled) return;
      if (!busyRef.current && !decodingRef.current && ts - lastFrameAtRef.current >= 180) {
        lastFrameAtRef.current = ts;
        decodingRef.current = true;
        void decodeQrFromVideo(video, canvas, ctx)
          .then((raw) => {
            if (!cancelled && raw) {
              return submitTicket(raw, "camera");
            }
            return undefined;
          })
          .finally(() => {
            decodingRef.current = false;
          });
      }
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cameraActive, submitTicket]);

  const handleImagePick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const decoded = await decodeQrFromFile(file);
      if (!decoded) {
        const msg = "No QR code found in that image. Try a clearer photo or enter the code manually.";
        setStatus({ kind: "error", message: msg });
        toast.error(msg);
        return;
      }
      await submitTicket(decoded, "image");
    } catch {
      const msg = "Could not read that image file.";
      setStatus({ kind: "error", message: msg });
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Session selector */}
      <section className="tf-card flex flex-col gap-3 p-5" aria-labelledby={sessionSelectId}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor={sessionSelectId} className="text-sm font-bold text-tf-text">
            Target session for check-in
          </Label>
          {selectedSession && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-tf-success-bg px-3 py-1 text-xs font-bold text-tf-success-text tabular-nums">
              <Users className="size-3.5" aria-hidden />
              {selectedCheckedIn} checked in
              {!selectedSession.plenary && ` / ${selectedSession.stats.capacity} cap`}
            </span>
          )}
        </div>

        <Select
          value={selectedSession?.id ?? ""}
          onValueChange={(value) => {
            if (value) setSelectedSessionId(value);
          }}
        >
          <SelectTrigger id={sessionSelectId} className="h-12 w-full rounded-[12px] border-tf-line-strong bg-tf-surface px-3.5 text-sm font-semibold">
            <SelectValue placeholder="Choose a session">
              {selectedSession
                ? `${selectedSession.title}${roomNames[selectedSession.roomId] ? ` · ${roomNames[selectedSession.roomId]}` : ""}`
                : "Choose a session"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-80">
            {sessions.map((s) => {
              const count = checkedInOverrides[s.id] ?? s.stats.checkedIn;
              const room = roomNames[s.roomId];
              return (
                <SelectItem key={s.id} value={s.id}>
                  <span className="flex flex-col py-0.5">
                    <span className="font-semibold">{s.title}</span>
                    <span className="text-xs text-tf-text-3 tabular-nums">
                      <TimeRange start={s.start} end={s.end} />
                      {room ? ` · ${room}` : ""} · {count} checked in
                    </span>
                  </span>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </section>

      <div className="grid gap-6 min-[900px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] min-[900px]:items-start">
        {/* Camera & image scanner */}
        <section className="tf-card flex flex-col gap-4 p-5" aria-label="Camera ticket scanner">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Scan ticket QR</h2>
              <p className="text-sm text-tf-text-2">
                Point the camera at an attendee’s ticket in <span className="font-semibold">My day</span>.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {cameraActive ? (
                <button type="button" onClick={stopCamera} className="tf-btn tf-btn--secondary">
                  <CameraOff aria-hidden /> Stop camera
                </button>
              ) : (
                <button type="button" onClick={() => void startCamera()} className="tf-btn tf-btn--primary">
                  <Camera aria-hidden /> Start camera
                </button>
              )}
            </div>
          </div>

          <div
            data-theme="dark"
            className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-[16px] border border-tf-line bg-tf-bg text-tf-text"
          >
            <video
              ref={videoRef}
              playsInline
              muted
              className={cn("size-full object-cover", !cameraActive && "hidden")}
            />
            {cameraActive ? (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between p-4">
                <span className="rounded-full bg-black/70 px-3 py-1 text-xs font-bold tracking-wide text-white uppercase">
                  Scanning for {eventName} tickets…
                </span>
                <div className="size-44 rounded-[20px] border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.3)]" />
                <span className="text-xs font-medium text-white/80">Hold steady inside the frame</span>
              </div>
            ) : (
              <div className="flex max-w-xs flex-col items-center gap-2 px-4 text-center">
                <QrCode className="size-12 text-tf-text-2" aria-hidden />
                <p className="text-sm font-semibold">Camera preview is off</p>
                <p className="text-xs text-tf-text-2">
                  Tap “Start camera” to scan live, or upload a ticket photo below.
                </p>
              </div>
            )}
          </div>

          {cameraError && (
            <p role="alert" className="tf-conflict">
              <AlertCircle aria-hidden />
              <span>{cameraError}</span>
            </p>
          )}

          {/* Photo upload fallback */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-tf-line bg-tf-surface-2 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Scan from photo</p>
              <p className="text-xs text-tf-text-3">Take or pick a picture of a QR ticket.</p>
            </div>
            <input
              ref={fileInputRef}
              id={fileInputId}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                void handleImagePick(file);
              }}
            />
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              className="min-h-11 px-4 font-semibold"
              onClick={() => fileInputRef.current?.click()}
            >
              <ImageUp aria-hidden />
              Choose image
            </Button>
          </div>
        </section>

        {/* Manual fallback + live status + recent scans */}
        <div className="flex flex-col gap-5">
          <section className="tf-card flex flex-col gap-3 p-5" aria-labelledby={manualInputId}>
            <div className="flex items-center gap-2">
              <Keyboard className="size-5 text-tf-text-2" aria-hidden />
              <h2 className="text-lg font-bold">Manual check-in</h2>
            </div>
            <p className="text-sm text-tf-text-2">
              Enter a ticket code (<code className="text-xs">TF:{slug}:a-2</code>), ticket ID (<code className="text-xs">A-2</code>), or attendee e-mail.
            </p>
            <form
              className="flex flex-col gap-2.5 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualValue.trim() || busy) return;
                void submitTicket(manualValue, "manual");
              }}
            >
              <Label htmlFor={manualInputId} className="sr-only">
                Ticket QR code, attendee ID, or e-mail
              </Label>
              <Input
                id={manualInputId}
                value={manualValue}
                onChange={(e) => setManualValue(e.target.value)}
                placeholder="Ticket code, ID or e-mail"
                disabled={busy}
                className="h-11 flex-1 rounded-[10px] border-tf-line-strong bg-tf-surface px-3"
              />
              <Button
                type="submit"
                disabled={busy || !manualValue.trim()}
                className="min-h-11 px-5 font-bold"
              >
                {busy ? "Checking in…" : "Check in"}
              </Button>
            </form>
          </section>

          {status?.kind === "success" && (
            <div
              role="status"
              aria-live="polite"
              className={cn(
                "flex items-start gap-3 rounded-[16px] border p-4",
                status.record.alreadyCheckedIn
                  ? "border-tf-warning-line bg-tf-warning-bg text-tf-warning-text"
                  : "border-tf-success-line bg-tf-success-bg text-tf-success-text",
              )}
            >
              {status.record.alreadyCheckedIn ? (
                <Info className="mt-0.5 size-5 shrink-0" aria-hidden />
              ) : (
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-base">{status.record.attendeeName}</strong>
                  {status.record.isExternal && <span className="tf-tag-guest">Guest</span>}
                  <span className="rounded-full border border-current/25 bg-tf-surface/80 px-2.5 py-0.5 text-xs font-extrabold">
                    {status.record.alreadyCheckedIn ? "Already checked in" : "Checked in"}
                  </span>
                </div>
                <p className="text-sm opacity-90">
                  {[status.record.company, status.record.attendeeEmail].filter(Boolean).join(" · ")}
                </p>
                <p className="text-xs font-semibold opacity-90 tabular-nums">
                  {status.record.sessionTitle} · {status.record.checkedInCount} checked in total
                </p>
              </div>
            </div>
          )}

          {status?.kind === "error" && (
            <div role="alert" className="tf-conflict rounded-[16px] p-4">
              <AlertCircle aria-hidden />
              <div>
                <p className="font-bold">Could not check in</p>
                <p>{status.message}</p>
              </div>
            </div>
          )}

          <section className="tf-card flex flex-col gap-3 p-5" aria-label="Recent check-ins">
            <h2 className="tf-overline">Recent scans</h2>
            {history.length === 0 ? (
              <p className="text-sm text-tf-text-3">No scans yet in this browser session.</p>
            ) : (
              <ul className="divide-y divide-tf-line">
                {history.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-tf-text">{item.attendeeName}</p>
                      <p className="truncate text-xs text-tf-text-3">{item.sessionTitle}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-bold",
                          item.alreadyCheckedIn
                            ? "bg-tf-warning-bg text-tf-warning-text"
                            : "bg-tf-success-bg text-tf-success-text",
                        )}
                      >
                        {item.alreadyCheckedIn ? "Already in" : "Checked in"}
                      </span>
                      <time dateTime={item.scannedAt} className="text-[11px] text-tf-text-3 tabular-nums">
                        {new Intl.DateTimeFormat("en-GB", {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                          timeZone: tz,
                        }).format(new Date(item.scannedAt))}
                      </time>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
