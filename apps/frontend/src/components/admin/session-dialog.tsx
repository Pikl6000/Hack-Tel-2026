"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Search } from "lucide-react";
import {
  type EventConfig,
  type Room,
  type SessionType,
  type SessionWithStats,
  type Speaker,
  type Track,
  SessionTypeSchema,
  checkSchedule,
  isoToZoned,
  zonedToIso,
} from "@hacktel/shared";
import { EditorDialog, sendJson } from "./editor-dialog";
import { Field, inputClass, textareaClass } from "./fields";

export type ProgramData = {
  event: EventConfig;
  rooms: Room[];
  tracks: Track[];
  speakers: Speaker[];
  sessions: SessionWithStats[];
};

const TYPE_LABELS: Record<SessionType, string> = {
  keynote: "Keynote",
  talk: "Talk",
  workshop: "Workshop",
  panel: "Panel",
  break: "Break",
  networking: "Networking",
};
export const sessionTypeLabel = (t: SessionType) => TYPE_LABELS[t];

/** "09:30" + 45 → "10:15" (clamped to the same day). */
function addMinutes(time: string, minutes: number) {
  const [h, m] = time.split(":").map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + minutes);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function initialDraft(program: ProgramData, session?: SessionWithStats | null) {
  const tz = program.event.timezone;
  if (session) {
    const start = isoToZoned(session.start, tz);
    return {
      title: session.title,
      type: session.type,
      date: start.date,
      startTime: start.time,
      endDate: isoToZoned(session.end, tz).date,
      endTime: isoToZoned(session.end, tz).time,
      roomId: session.roomId,
      trackId: session.trackId ?? "",
      speakerIds: session.speakerIds,
      capacity: session.capacity ? String(session.capacity) : "",
      language: session.language,
      plenary: session.plenary,
      description: session.description,
      slidesUrl: session.slidesUrl ?? "",
      teamsJoinUrl: session.teamsJoinUrl ?? "",
      recordingUrl: session.recordingUrl ?? "",
    };
  }
  const start = isoToZoned(program.event.start, tz);
  return {
    title: "",
    type: "talk" as SessionType,
    date: start.date,
    startTime: start.time,
    endDate: start.date,
    endTime: addMinutes(start.time, 45),
    roomId: program.rooms[0]?.id ?? "",
    trackId: "",
    speakerIds: [] as string[],
    capacity: "",
    language: program.event.languages[0] ?? "EN",
    plenary: false,
    description: "",
    slidesUrl: "",
    teamsJoinUrl: "",
    recordingUrl: "",
  };
}

type Draft = ReturnType<typeof initialDraft>;

/** Draft → ISO start/end in the event's zone, or null while the times are incomplete. */
function draftTimes(d: Draft, tz: string) {
  if (!d.date || !d.startTime || !d.endDate || !d.endTime) return null;
  try {
    return { start: zonedToIso(d.date, d.startTime, tz), end: zonedToIso(d.endDate, d.endTime, tz) };
  } catch {
    return null;
  }
}

/** Create (no `session`) or edit a session. Shows schedule conflicts live, before saving. */
export function SessionDialog({
  slug,
  program,
  session,
  open,
  onOpenChange,
}: {
  slug: string;
  program: ProgramData;
  session?: SessionWithStats | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { event, rooms, tracks, speakers, sessions } = program;
  const tz = event.timezone;
  const [d, setD] = useState(() => initialDraft(program, session));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [speakerQuery, setSpeakerQuery] = useState("");

  const set =
    <K extends keyof Draft>(key: K) =>
    (value: Draft[K]) => {
      setD((prev) => {
        const next = { ...prev, [key]: value };
        // Most sessions end on the day they start: keep the end date in step until it is changed.
        if (key === "date" && prev.endDate === prev.date) next.endDate = value as string;
        return next;
      });
      setErrors((prev) => ({ ...prev, [key === "date" || key === "startTime" ? "start" : key === "endTime" || key === "endDate" ? "end" : key]: "" }));
    };
  const onInput = (key: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    set(key)(e.target.value as never);

  const times = draftTimes(d, tz);
  const capacity = d.capacity.trim() ? Number(d.capacity) : undefined;
  const multiDay = isoToZoned(event.start, tz).date !== isoToZoned(event.end, tz).date;
  const showEndDate = multiDay || d.endDate !== d.date;
  const timeError =
    times && Date.parse(times.end) <= Date.parse(times.start)
      ? showEndDate && d.endDate === d.date
        ? "End must be after start. Ends the next day? Change the end date."
        : "End must be after start"
      : undefined;
  // People who already have a seat: the effective limit may not drop below them.
  const seat = { id: session?.id, booked: session?.stats.going ?? 0, plenary: d.plenary, capacity };
  const SEAT_CODES = ["room_conflict", "over_capacity", "below_booked"];

  // Same rules as the backend, evaluated on every change.
  const issues = useMemo(() => {
    if (!times || timeError || !d.roomId) return [];
    return checkSchedule({ ...seat, ...times, roomId: d.roomId }, { event, rooms, sessions });
  }, [times?.start, times?.end, timeError, d.roomId, capacity, d.plenary, session, event, rooms, sessions]); // eslint-disable-line react-hooks/exhaustive-deps

  const issue = (path: string) => issues.find((i) => i.path[0] === path)?.message;
  const blocking = issues.length > 0 || Boolean(timeError);

  // Rooms that are free in this slot and big enough: one tap fixes a conflict.
  const freeRooms = useMemo(() => {
    if (!times || timeError || !issues.some((i) => SEAT_CODES.includes(i.code))) return [];
    return rooms.filter(
      (r) =>
        r.id !== d.roomId &&
        !checkSchedule({ ...seat, ...times, roomId: r.id }, { event, rooms, sessions }).some((i) => SEAT_CODES.includes(i.code)),
    );
  }, [issues]); // eslint-disable-line react-hooks/exhaustive-deps

  const err = (key: string) => errors[key] || undefined;
  const aria = (key: string, id: string, warn?: string) => ({
    "aria-invalid": err(key) || warn ? true : undefined,
    "aria-describedby": err(key) ? `${id}-error` : warn ? `${id}-warn` : `${id}-hint`,
  });

  const room = rooms.find((r) => r.id === d.roomId);
  const filteredSpeakers = useMemo(() => {
    const q = speakerQuery.trim().toLowerCase();
    const list = q ? speakers.filter((s) => `${s.name} ${s.company}`.toLowerCase().includes(q)) : speakers;
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [speakers, speakerQuery]);
  const languages = event.languages.includes(d.language) ? event.languages : [...event.languages, d.language];

  async function save() {
    const local: Record<string, string> = {};
    if (!d.title.trim()) local.title = "Give the session a title";
    if (!times) local.start = "Pick a date, start and end time";
    if (!d.roomId) local.roomId = "Pick a room";
    if (d.capacity.trim() && !(Number.isInteger(capacity) && capacity! > 0)) local.capacity = "Use a whole number of seats";
    if (Object.keys(local).length) return setErrors(local);
    if (blocking) return;

    setBusy(true);
    const res = await sendJson(session ? `/api/events/${slug}/sessions/${session.id}` : `/api/events/${slug}/sessions`, session ? "PUT" : "POST", {
      title: d.title,
      type: d.type,
      ...times,
      roomId: d.roomId,
      trackId: d.trackId || undefined,
      speakerIds: d.speakerIds,
      capacity: capacity ?? null,
      language: d.language,
      plenary: d.plenary,
      description: d.description,
      slidesUrl: d.slidesUrl,
      teamsJoinUrl: d.teamsJoinUrl,
      recordingUrl: d.recordingUrl,
    });
    setBusy(false);
    if (!res.ok) return setErrors(res.errors);
    toast.success(session ? "Session saved" : `“${d.title.trim()}” added to the agenda`);
    onOpenChange(false);
    router.refresh();
  }

  async function remove() {
    if (!session) return;
    setBusy(true);
    const res = await sendJson(`/api/events/${slug}/sessions/${session.id}`, "DELETE");
    setBusy(false);
    if (!res.ok) return;
    toast.success(`“${session.title}” deleted`);
    onOpenChange(false);
    router.refresh();
  }

  const booked = session ? session.stats.going + session.stats.waitlist : 0;

  return (
    <EditorDialog
      open={open}
      onOpenChange={onOpenChange}
      title={session ? "Edit session" : "New session"}
      description={`Times are in the event’s time zone (${tz}).`}
      busy={busy}
      saveLabel={session ? "Save session" : "Add session"}
      saveDisabled={blocking}
      onSubmit={save}
      onDelete={session ? remove : undefined}
      deleteWarning={
        booked > 0
          ? `Delete “${session?.title}”? ${booked} ${booked === 1 ? "person has" : "people have"} it in their agenda; they lose it, and its Q&A and feedback go too.`
          : `Delete “${session?.title}”? Its Q&A and feedback go too.`
      }
    >
      <Field id="se-title" label="Title" error={err("title")}>
        <input id="se-title" required maxLength={160} value={d.title} onChange={onInput("title")} className={inputClass} {...aria("title", "se-title")} />
      </Field>

      <div className="grid gap-4 min-[480px]:grid-cols-2">
        <Field id="se-type" label="Type">
          <select
            id="se-type"
            value={d.type}
            onChange={(e) => {
              const type = e.target.value as SessionType;
              // Breaks and keynotes are usually for everyone; only preset it for new sessions.
              setD((prev) => ({ ...prev, type, plenary: session ? prev.plenary : type === "break" || type === "keynote" || type === "networking" }));
            }}
            className={inputClass}
          >
            {SessionTypeSchema.options.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="se-track" label="Track" error={err("trackId")}>
          <select id="se-track" value={d.trackId} onChange={onInput("trackId")} className={inputClass}>
            <option value="">No track</option>
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-bold">When</legend>
        <div className={showEndDate ? "grid grid-cols-[1.4fr_1fr] gap-3" : "grid grid-cols-2 gap-3 min-[480px]:grid-cols-[1.4fr_1fr_1fr]"}>
          <Field id="se-date" label={showEndDate ? "Start date" : "Date"} className={showEndDate ? undefined : "col-span-2 min-[480px]:col-span-1"} error={err("start")}>
            <input
              id="se-date"
              type="date"
              required
              min={isoToZoned(event.start, tz).date}
              max={isoToZoned(event.end, tz).date}
              value={d.date}
              onChange={onInput("date")}
              className={inputClass}
              {...aria("start", "se-date", issue("start"))}
            />
          </Field>
          <Field id="se-start" label="Starts">
            <input id="se-start" type="time" required step={300} value={d.startTime} onChange={onInput("startTime")} className={inputClass} {...aria("start", "se-start", issue("start"))} />
          </Field>
          {showEndDate && (
            <Field id="se-end-date" label="End date">
              <input
                id="se-end-date"
                type="date"
                required
                min={d.date || isoToZoned(event.start, tz).date}
                max={isoToZoned(event.end, tz).date}
                value={d.endDate}
                onChange={onInput("endDate")}
                className={inputClass}
                {...aria("end", "se-end-date", timeError)}
              />
            </Field>
          )}
          <Field id="se-end" label="Ends" error={err("end") ?? timeError}>
            <input id="se-end" type="time" required step={300} value={d.endTime} onChange={onInput("endTime")} className={inputClass} {...aria("end", "se-end", timeError)} />
          </Field>
        </div>
        {issue("start") && <Warning id="se-date-warn">{issue("start")}</Warning>}
      </fieldset>

      <div className="flex flex-col gap-3">
        <div className="grid gap-4 min-[480px]:grid-cols-[1.4fr_1fr]">
          <Field id="se-room" label="Room" error={err("roomId")}>
            <select id="se-room" required value={d.roomId} onChange={onInput("roomId")} className={inputClass} {...aria("roomId", "se-room", issue("roomId"))}>
              {rooms.length === 0 && <option value="">Add a room first</option>}
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · {r.capacity} seats
                </option>
              ))}
            </select>
          </Field>
          <Field
            id="se-cap"
            label="Seats"
            error={err("capacity")}
            hint={room ? `Empty = the room’s ${room.capacity}` : undefined}
          >
            <input
              id="se-cap"
              type="number"
              inputMode="numeric"
              min={1}
              placeholder={room ? String(room.capacity) : ""}
              value={d.capacity}
              onChange={onInput("capacity")}
              className={inputClass}
              {...aria("capacity", "se-cap", issue("capacity"))}
            />
          </Field>
        </div>
        {issue("roomId") && <Warning id="se-room-warn">{issue("roomId")}</Warning>}
        {issue("capacity") && <Warning id="se-cap-warn">{issue("capacity")}</Warning>}
        {freeRooms.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-tf-text-2">Free at this time:</span>
            <div className="flex flex-wrap gap-2">
              {freeRooms.map((r) => (
                <button key={r.id} type="button" className="tf-chip" onClick={() => set("roomId")(r.id)}>
                  {r.name} <span className="font-normal text-tf-text-3">{r.capacity}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[12px] bg-tf-surface-2 px-3.5 py-3 text-[14px]">
          <input
            type="checkbox"
            checked={d.plenary}
            onChange={(e) => set("plenary")(e.target.checked)}
            className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]"
          />
          <span>
            <span className="font-semibold">Plenary</span>
            <span className="block text-[13px] text-tf-text-2">For everyone, no registration and no seat limit shown.</span>
          </span>
        </label>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-bold">
          Speakers <span className="font-semibold text-tf-text-3 tabular-nums">({d.speakerIds.length})</span>
        </legend>
        {speakers.length === 0 ? (
          <p className="text-[13px] text-tf-text-3">No speakers yet. Add them in the Speakers tab.</p>
        ) : (
          <>
            {speakers.length > 8 && (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-tf-text-3" aria-hidden />
                <input
                  type="search"
                  aria-label="Search speakers"
                  placeholder="Search speakers"
                  value={speakerQuery}
                  onChange={(e) => setSpeakerQuery(e.target.value)}
                  className={`${inputClass} h-11 pl-10`}
                />
              </div>
            )}
            <ul className="flex max-h-56 flex-col overflow-y-auto rounded-[12px] border border-tf-line" aria-label="Speakers">
              {filteredSpeakers.map((s) => {
                const checked = d.speakerIds.includes(s.id);
                return (
                  <li key={s.id} className="border-b border-tf-line last:border-b-0">
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3.5 py-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => set("speakerIds")(checked ? d.speakerIds.filter((x) => x !== s.id) : [...d.speakerIds, s.id])}
                        className="size-5 shrink-0 accent-[var(--accent)]"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] font-semibold">{s.name}</span>
                        <span className="block truncate text-[12px] text-tf-text-3">{[s.title, s.company].filter(Boolean).join(" · ")}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
              {filteredSpeakers.length === 0 && <li className="px-3.5 py-3 text-[13px] text-tf-text-3">Nobody matches.</li>}
            </ul>
          </>
        )}
      </fieldset>

      <Field id="se-desc" label="Description" error={err("description")}>
        <textarea id="se-desc" rows={3} maxLength={5000} value={d.description} onChange={onInput("description")} className={textareaClass} />
      </Field>

      <details className="group rounded-[12px] border border-tf-line px-3.5 py-2" open={Boolean(d.slidesUrl || d.teamsJoinUrl || d.recordingUrl || errors.slidesUrl || errors.teamsJoinUrl || errors.recordingUrl)}>
        <summary className="flex min-h-10 cursor-pointer items-center text-sm font-bold">Language &amp; links</summary>
        <div className="flex flex-col gap-4 pt-2 pb-2">
          <Field id="se-lang" label="Language">
            <select id="se-lang" value={d.language} onChange={onInput("language")} className={inputClass}>
              {languages.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field id="se-slides" label="Slides link" error={err("slidesUrl")} hint="https:// link or a file path like /slides/talk.pdf. Shown on the session page.">
            <input id="se-slides" type="text" inputMode="url" maxLength={500} value={d.slidesUrl} onChange={onInput("slidesUrl")} className={inputClass} {...aria("slidesUrl", "se-slides")} />
          </Field>
          <Field id="se-teams" label="Teams join link" error={err("teamsJoinUrl")} hint="For remote attendees.">
            <input id="se-teams" type="url" maxLength={500} value={d.teamsJoinUrl} onChange={onInput("teamsJoinUrl")} className={inputClass} {...aria("teamsJoinUrl", "se-teams")} />
          </Field>
          <Field id="se-rec" label="Recording link" error={err("recordingUrl")}>
            <input id="se-rec" type="text" inputMode="url" maxLength={500} value={d.recordingUrl} onChange={onInput("recordingUrl")} className={inputClass} {...aria("recordingUrl", "se-rec")} />
          </Field>
        </div>
      </details>
    </EditorDialog>
  );
}

function Warning({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="tf-conflict" role="alert">
      <AlertTriangle aria-hidden />
      <span>{children}</span>
    </p>
  );
}
