"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { CircleAlert, CircleDashed, Clock, MapPin, TriangleAlert, Wifi } from "lucide-react";
import { formatDate, formatRange, formatTime, type DraftChange, type DraftChangeKind, type DraftIssue, type DraftIssueSeverity, type EventDraft } from "@hacktel/shared";
import { cn } from "@/lib/utils";

/**
 * Live preview of the event builder chat (#97, docs/EVENT_CHAT.md "Live preview").
 * Shows the draft section by section, the issues from `checkDraft` and, when
 * editing a saved event, a new / changed / removed mark on every item.
 */

type Section = "rooms" | "tracks" | "speakers" | "sessions";

/** Element id of the preview item an issue path points to ("sessions.<key>.roomKey" → that session). */
export function issueTarget(path: string) {
  const [section, key] = path.split(".");
  if (section === "event") return "preview-event";
  if (key && ["rooms", "tracks", "speakers", "sessions"].includes(section)) return `preview-${section}-${key}`;
  return `preview-${section}`;
}

const SEVERITY_ORDER: DraftIssueSeverity[] = ["error", "missing", "warning"];
const SEVERITY_TITLE: Record<DraftIssueSeverity, string> = { error: "Errors", missing: "Still needed", warning: "Worth a look" };

const severityStyle: Record<DraftIssueSeverity, string> = {
  error: "border-tf-accent-subtle-line bg-tf-accent-subtle text-tf-accent-text",
  missing: "border-tf-line bg-tf-sunken text-tf-text-2",
  warning: "border-tf-warning-line bg-tf-warning-bg text-tf-warning-text",
};

function SeverityIcon({ severity, className }: { severity: DraftIssueSeverity; className?: string }) {
  const Icon = severity === "error" ? CircleAlert : severity === "warning" ? TriangleAlert : CircleDashed;
  return <Icon className={cn("size-4 shrink-0", className)} aria-hidden />;
}

const CHANGE_STYLE: Record<DraftChangeKind, string> = {
  new: "bg-tf-success-bg text-tf-success-text",
  changed: "bg-tf-info-bg text-tf-info-text",
  removed: "bg-tf-sunken text-tf-text-3",
};

function ChangeBadge({ kind }: { kind?: DraftChangeKind }) {
  if (!kind) return null;
  return <span className={cn("tf-badge tf-badge--pill shrink-0 uppercase", CHANGE_STYLE[kind])}>{kind}</span>;
}

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export type DraftPreviewProps = {
  mode: "create" | "edit";
  draft: EventDraft | null;
  issues: DraftIssue[];
  changes?: DraftChange[];
  /** Server error tied to a field, e.g. the slug is taken (409). */
  slugError?: string | null;
  /** Sticky confirm area at the bottom. */
  footer?: ReactNode;
  footerClassName?: string;
  className?: string;
};

export function DraftPreview({ mode, draft, issues, changes = [], slugError, footer, footerClassName, className }: DraftPreviewProps) {
  const [onlyChanges, setOnlyChanges] = useState(false);
  const d = draft ?? { event: {}, rooms: [], tracks: [], speakers: [], sessions: [] };
  const e = d.event;
  const tz = e.timezone ?? "UTC";

  const kindOf = new Map(changes.filter((c) => c.key).map((c) => [`${c.section}:${c.key}`, c.kind]));
  const removed = (section: Section) => changes.filter((c) => c.section === section && c.kind === "removed");
  const eventChange = changes.find((c) => c.section === "event");
  const hide = (section: Section, key: string) => mode === "edit" && onlyChanges && !kindOf.has(`${section}:${key}`);
  /** Something to list in a section (items left after "Only changes", or removed items). */
  const shows = (section: Section, items: { key: string }[]) => items.some((x) => !hide(section, x.key)) || removed(section).length > 0;
  const none = (section: Section, items: { key: string }[], text: string) => empty(items.length ? "No changes here" : text);

  const issuesAt = (id: string) => issues.filter((i) => i.severity !== "missing" && issueTarget(i.path) === id);
  const blocking = issues.filter((i) => i.severity !== "warning").length;

  const itemClass = (section: Section, key: string) => {
    const kind = kindOf.get(`${section}:${key}`);
    return cn(
      "scroll-mt-4 rounded-lg border px-3 py-2",
      kind === "new" ? "border-tf-success-line bg-tf-success-bg/40" : kind === "changed" ? "border-tf-line-strong bg-tf-info-bg/40" : "border-tf-line bg-tf-surface",
    );
  };

  const trackColor = (key?: string) => d.tracks.find((t) => t.key === key)?.color;
  const roomName = (key: string) => d.rooms.find((r) => r.key === key)?.name ?? key;
  const speakerNames = (keys: string[]) => keys.map((k) => d.speakers.find((s) => s.key === k)?.name ?? k).join(", ");

  // Programme grouped by start time (like the agenda), then by room. The AI may write
  // times with "Z" or any offset, so compare instants, not text.
  const at = (iso: string) => Date.parse(iso) || 0;
  const sessions = [...d.sessions].sort((a, b) => at(a.start) - at(b.start) || roomName(a.roomKey).localeCompare(roomName(b.roomKey)));
  const slots: { start: string; items: typeof sessions }[] = [];
  for (const s of sessions) {
    const last = slots.at(-1);
    if (last && at(last.start) === at(s.start)) last.items.push(s);
    else slots.push({ start: s.start, items: [s] });
  }

  const empty = (text: string) => <p className="text-sm text-tf-text-3">{text}</p>;
  const removedList = (section: Section) =>
    removed(section).map((c) => (
      <li key={`removed-${c.key}`} className="flex items-center gap-2 rounded-lg border border-dashed border-tf-line px-3 py-2 text-sm text-tf-text-3">
        <ChangeBadge kind="removed" />
        <span className="min-w-0 truncate line-through">{c.label}</span>
      </li>
    ));

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="flex flex-wrap items-center gap-2 border-b border-tf-line bg-tf-surface px-4 py-3" role="status">
        <span className="tf-badge border border-tf-warning-line bg-tf-warning-bg text-tf-warning-text">
          {mode === "create" ? "Draft – not saved yet" : changes.length ? `Unsaved changes · ${changes.length}` : "No changes yet"}
        </span>
        <span className="text-sm text-tf-text-2">
          {blocking ? `${blocking} open ${blocking === 1 ? "issue" : "issues"}` : issues.length ? "Ready · only warnings" : "Ready"}
        </span>
        {mode === "edit" && changes.length > 0 && (
          <label className="ml-auto inline-flex items-center gap-2 text-sm text-tf-text-2">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={onlyChanges} onChange={(ev) => setOnlyChanges(ev.target.checked)} />
            Only changes
          </label>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 py-4">
        {/* 1. Event */}
        <PreviewSection id="preview-event" title="Event" badge={eventChange ? <ChangeBadge kind="changed" /> : null}>
          <div className={cn("space-y-1.5 rounded-lg border p-3", eventChange ? "border-tf-line-strong bg-tf-info-bg/40" : "border-tf-line bg-tf-surface")}>
            <div className="flex items-start gap-2">
              {e.brandColor && <span className="mt-1.5 size-3 shrink-0 rounded-full border border-tf-line" style={{ background: e.brandColor }} aria-label={`Brand colour ${e.brandColor}`} />}
              <p className={cn("text-lg leading-6 font-extrabold", !e.name && "text-tf-text-3")}>{e.name ?? "No name yet"}</p>
            </div>
            {e.tagline && <p className="text-sm text-tf-text-2">{e.tagline}</p>}
            <p className="text-sm text-tf-text-2">
              <span className="font-mono text-[13px]">/e/{e.slug ?? "…"}</span>
            </p>
            {slugError && (
              <p className="tf-conflict" role="alert">
                <CircleAlert aria-hidden /> {slugError}
              </p>
            )}
            <p className="flex items-start gap-1.5 text-sm">
              <Clock className="mt-0.5 size-4 shrink-0 text-tf-text-3" aria-hidden />
              <span>
              {e.start && e.end ? (
                safe(
                  () =>
                    formatDate(e.start!, tz) === formatDate(e.end!, tz)
                      ? `${formatDate(e.start!, tz)} · ${formatRange(e.start!, e.end!, tz)}`
                      : `${formatDate(e.start!, tz)} – ${formatDate(e.end!, tz)}`,
                  `${e.start} – ${e.end}`,
                )
              ) : (
                <span className="text-tf-text-3">No date yet</span>
              )}
              {e.timezone && <span className="text-tf-text-3"> ({e.timezone})</span>}
              </span>
            </p>
            <p className="flex items-start gap-1.5 text-sm">
              <MapPin className="mt-0.5 size-4 shrink-0 text-tf-text-3" aria-hidden />
              {e.venue ? (
                <span>
                  {e.venue.name}
                  {e.venue.address && <span className="text-tf-text-2"> · {e.venue.address}</span>}
                </span>
              ) : (
                <span className="text-tf-text-3">No venue yet</span>
              )}
            </p>
            {eventChange && <p className="text-xs text-tf-info-text">Changed: {eventChange.label}</p>}
            <IssueList issues={issuesAt("preview-event")} />
          </div>
        </PreviewSection>

        {/* 2. Rooms */}
        <PreviewSection id="preview-rooms" title="Rooms" count={d.rooms.length}>
          {shows("rooms", d.rooms) ? (
            <ul className="grid gap-2 min-[560px]:grid-cols-2">
              {d.rooms.map((r) =>
                hide("rooms", r.key) ? null : (
                  <li key={r.key} id={`preview-rooms-${r.key}`} className={itemClass("rooms", r.key)}>
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate font-bold">{r.name}</span>
                      <ChangeBadge kind={kindOf.get(`rooms:${r.key}`)} />
                    </div>
                    <p className="text-sm text-tf-text-2">{[`${r.capacity} seats`, r.floor].filter(Boolean).join(" · ")}</p>
                    <IssueList issues={issuesAt(`preview-rooms-${r.key}`)} />
                  </li>
                ),
              )}
              {removedList("rooms")}
            </ul>
          ) : (
            none("rooms", d.rooms, "No rooms yet")
          )}
        </PreviewSection>

        {/* 3. Tracks */}
        <PreviewSection id="preview-tracks" title="Tracks" count={d.tracks.length}>
          {shows("tracks", d.tracks) ? (
            <ul className="flex flex-wrap gap-2">
              {d.tracks.map((t) =>
                hide("tracks", t.key) ? null : (
                  <li key={t.key} id={`preview-tracks-${t.key}`} className={cn(itemClass("tracks", t.key), "inline-flex items-center gap-2 py-1.5")}>
                    <span className="size-2.5 rounded-full" style={{ background: t.color }} aria-hidden />
                    <span className="text-sm font-semibold">{t.name}</span>
                    <ChangeBadge kind={kindOf.get(`tracks:${t.key}`)} />
                  </li>
                ),
              )}
              {removedList("tracks")}
            </ul>
          ) : (
            none("tracks", d.tracks, "No tracks yet (optional)")
          )}
        </PreviewSection>

        {/* 4. Speakers */}
        <PreviewSection id="preview-speakers" title="Speakers" count={d.speakers.length}>
          {shows("speakers", d.speakers) ? (
            <ul className="grid gap-2 min-[560px]:grid-cols-2">
              {d.speakers.map((s) =>
                hide("speakers", s.key) ? null : (
                  <li key={s.key} id={`preview-speakers-${s.key}`} className={itemClass("speakers", s.key)}>
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate font-bold">{s.name}</span>
                      <ChangeBadge kind={kindOf.get(`speakers:${s.key}`)} />
                    </div>
                    {(s.title || s.company) && <p className="text-sm text-tf-text-2">{[s.title, s.company].filter(Boolean).join(" · ")}</p>}
                  </li>
                ),
              )}
              {removedList("speakers")}
            </ul>
          ) : (
            none("speakers", d.speakers, "No speakers yet. The AI adds only people you name.")
          )}
        </PreviewSection>

        {/* 5. Programme */}
        <PreviewSection id="preview-sessions" title="Programme" count={d.sessions.length}>
          {shows("sessions", d.sessions) ? (
            <div className="space-y-4">
              {slots.map((slot) => {
                const visible = slot.items.filter((s) => !hide("sessions", s.key));
                if (!visible.length) return null;
                return (
                  <div key={slot.start} className="space-y-2">
                    <p className="text-[13px] font-extrabold text-tf-text-2">
                      {safe(() => `${formatDate(slot.start, tz)} · ${formatTime(slot.start, tz)}`, slot.start)}
                    </p>
                    <ul className="space-y-2">
                      {visible.map((s) => {
                        const own = issuesAt(`preview-sessions-${s.key}`);
                        const color = trackColor(s.trackKey);
                        return (
                          <li
                            key={s.key}
                            id={`preview-sessions-${s.key}`}
                            className={cn(itemClass("sessions", s.key), "relative overflow-hidden pl-4")}
                            style={color ? ({ "--draft-track": color } as CSSProperties) : undefined}
                          >
                            <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-[var(--draft-track,var(--color-tf-line-strong))]" />
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="tf-badge tf-badge--type">{s.type}</span>
                              {own.some((i) => i.severity === "error") ? (
                                <SeverityIcon severity="error" className="text-tf-accent-text" />
                              ) : own.length ? (
                                <SeverityIcon severity="warning" className="text-tf-warning-icon" />
                              ) : null}
                              <span className="ml-auto">
                                <ChangeBadge kind={kindOf.get(`sessions:${s.key}`)} />
                              </span>
                            </div>
                            <p className="mt-1 leading-snug font-bold">{s.title}</p>
                            <p className="mt-0.5 text-sm text-tf-text-2">
                              {safe(() => formatRange(s.start, s.end, tz), "")} · {roomName(s.roomKey)}
                              {s.capacity ? ` · ${s.capacity} seats` : ""}
                            </p>
                            {s.speakerKeys.length > 0 && <p className="text-sm text-tf-text-3">{speakerNames(s.speakerKeys)}</p>}
                            <IssueList issues={own} />
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
              {removed("sessions").length > 0 && <ul className="space-y-2">{removedList("sessions")}</ul>}
            </div>
          ) : (
            none("sessions", d.sessions, "No sessions yet")
          )}
        </PreviewSection>

        {/* 6. Practical info */}
        <PreviewSection id="preview-info" title="Practical info" count={e.info?.length}>
          {e.info?.length || e.wifi ? (
            <div className="space-y-2">
              {e.wifi && (
                <p className="flex items-center gap-1.5 text-sm">
                  <Wifi className="size-4 text-tf-text-3" aria-hidden /> Wi-Fi: <strong>{e.wifi.ssid}</strong>
                </p>
              )}
              {e.info?.map((section, i) => (
                <details key={`${section.title}-${i}`} className="rounded-lg border border-tf-line bg-tf-surface px-3 py-2 text-sm">
                  <summary className="cursor-pointer font-semibold">{section.title}</summary>
                  <p className="mt-1.5 whitespace-pre-line text-tf-text-2">{section.body}</p>
                </details>
              ))}
            </div>
          ) : (
            empty("No practical info yet (optional)")
          )}
        </PreviewSection>

        {/* 7. Issues */}
        <PreviewSection id="preview-issues" title="Issues" count={issues.length}>
          {issues.length ? (
            <div className="space-y-3">
              {SEVERITY_ORDER.map((severity) => {
                const list = issues.filter((i) => i.severity === severity);
                if (!list.length) return null;
                return (
                  <div key={severity} className="space-y-1.5">
                    <p className="tf-overline">{SEVERITY_TITLE[severity]}</p>
                    <ul className="space-y-1.5">
                      {list.map((issue, i) => (
                        <li key={`${issue.path}-${i}`}>
                          <button
                            type="button"
                            className={cn("flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm", severityStyle[severity])}
                            onClick={() => document.getElementById(issueTarget(issue.path))?.scrollIntoView({ behavior: "smooth", block: "center" })}
                          >
                            <SeverityIcon severity={severity} className="mt-0.5" />
                            <span className="min-w-0">{issue.message}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          ) : (
            empty(draft ? "No issues" : "Start the chat and the draft appears here.")
          )}
        </PreviewSection>
      </div>

      {footer && <div className={cn("border-t border-tf-line bg-tf-surface px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]", footerClassName)}>{footer}</div>}
    </div>
  );
}

function PreviewSection({ id, title, count, badge, children }: { id: string; title: string; count?: number; badge?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-4 space-y-2">
      <h3 id={`${id}-title`} className="flex items-center gap-2 text-[15px] font-extrabold">
        {title}
        {count ? <span className="tf-badge tf-badge--pill">{count}</span> : null}
        {badge}
      </h3>
      {children}
    </section>
  );
}

function IssueList({ issues }: { issues: DraftIssue[] }) {
  if (!issues.length) return null;
  return (
    <ul className="mt-1.5 space-y-1">
      {issues.map((issue, i) => (
        <li
          key={`${issue.path}-${i}`}
          className={cn("flex items-start gap-1.5 text-[13px] leading-[18px]", issue.severity === "error" ? "text-tf-accent-text" : "text-tf-warning-text")}
        >
          <SeverityIcon severity={issue.severity} className="mt-px size-3.5" />
          <span>{issue.message}</span>
        </li>
      ))}
    </ul>
  );
}
