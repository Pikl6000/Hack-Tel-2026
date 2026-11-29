"use client";

import { useEffect, useRef } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { EventConfig } from "@hacktel/shared";
import { Field, inputClass, textareaClass } from "./fields";

export type InfoSection = { key: number; title: string; body: string };

/** Typical sections. "Getting here" shows under the map, "Help desk" under "Need help?". */
const SUGGESTED = ["Getting here", "Help desk", "Registration desk", "Accessibility"];
export const MAX_SECTIONS = 12;

/** Deterministic 1-based keys keep SSR and client hydration identical across requests. */
export function toSections(info: EventConfig["info"] = []): InfoSection[] {
  return info.map((entry, index) => ({ key: index + 1, title: entry.title, body: entry.body }));
}

/** Keeps field errors (`info.<index>.title|body`) attached to the same row across edits and removals. */
export function remapSectionErrors(
  prev: InfoSection[],
  next: InfoSection[],
  errors: Record<string, string>,
): Record<string, string> {
  const hasInfoErrors = Object.keys(errors).some((k) => k === "info" || k.startsWith("info."));
  if (!hasInfoErrors) return errors;
  const nextErrors: Record<string, string> = {};
  for (const [k, v] of Object.entries(errors)) {
    if (k === "info") {
      if (next.length > MAX_SECTIONS) nextErrors[k] = v;
    } else if (!k.startsWith("info.")) {
      nextErrors[k] = v;
    }
  }
  const nextIndexByKey = new Map(next.map((s, i) => [s.key, i]));
  prev.forEach((s, oldIndex) => {
    const newIndex = nextIndexByKey.get(s.key);
    if (newIndex === undefined) return;
    const titleError = errors[`info.${oldIndex}.title`];
    if (titleError && next[newIndex].title === s.title) nextErrors[`info.${newIndex}.title`] = titleError;
    const bodyError = errors[`info.${oldIndex}.body`];
    if (bodyError && next[newIndex].body === s.body) nextErrors[`info.${newIndex}.body`] = bodyError;
  });
  return nextErrors;
}

/** Practical info sections shown on the event's Practical info page. */
export function InfoSectionsEditor({
  sections,
  onChange,
  errors,
}: {
  sections: InfoSection[];
  onChange: (next: InfoSection[]) => void;
  errors: Record<string, string>;
}) {
  const list = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string | null>(null);
  // Move focus right after the new row renders, so typing straight away lands in it.
  useEffect(() => {
    if (!focusNext.current) return;
    list.current?.querySelector<HTMLElement>(`#${focusNext.current}`)?.focus();
    focusNext.current = null;
  }, [sections]);
  const used = new Set(sections.map((s) => s.title.trim().toLowerCase()));
  const full = sections.length >= MAX_SECTIONS;

  function add(title = "") {
    if (full) return;
    const key = sections.reduce((max, s) => Math.max(max, s.key), 0) + 1;
    // Focus what still has to be written: the text for a suggested title, otherwise the title.
    focusNext.current = `info-${key}-${title ? "body" : "title"}`;
    onChange([...sections, { key, title, body: "" }]);
  }
  const update = (key: number, patch: Partial<InfoSection>) => onChange(sections.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const aria = (error: string | undefined, id: string) => ({ "aria-invalid": error ? true : undefined, "aria-describedby": error ? `${id}-error` : undefined });

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-tf-text-2">
        Shown on the Practical info page. A section titled “Getting here” appears under the map, “Help desk” or “Contact” under “Need help?”.
      </p>
      <div ref={list} className="flex flex-col gap-3">
        {sections.map((s, i) => {
          const titleError = errors[`info.${i}.title`];
          const bodyError = errors[`info.${i}.body`];
          return (
            <div key={s.key} className="flex flex-col gap-3 rounded-[12px] border border-tf-line p-3.5">
              <div className="flex items-end gap-2">
                <Field id={`info-${s.key}-title`} label="Title" error={titleError} className="flex-1">
                  <input
                    id={`info-${s.key}-title`}
                    maxLength={80}
                    value={s.title}
                    onChange={(e) => update(s.key, { title: e.target.value })}
                    className={inputClass}
                    {...aria(titleError, `info-${s.key}-title`)}
                  />
                </Field>
                <button
                  type="button"
                  className="tf-btn tf-btn--ghost size-12 shrink-0 p-0"
                  aria-label={`Remove section ${s.title || i + 1}`}
                  onClick={() => onChange(sections.filter((x) => x.key !== s.key))}
                >
                  <Trash2 aria-hidden />
                </button>
              </div>
              <Field id={`info-${s.key}-body`} label="Text" error={bodyError}>
                <textarea
                  id={`info-${s.key}-body`}
                  rows={3}
                  maxLength={2000}
                  value={s.body}
                  onChange={(e) => update(s.key, { body: e.target.value })}
                  className={textareaClass}
                  {...aria(bodyError, `info-${s.key}-body`)}
                />
              </Field>
            </div>
          );
        })}
      </div>
      {errors.info && (
        <span className="text-[13px] font-semibold text-tf-warning-text" role="alert">
          {errors.info}
        </span>
      )}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED.filter((title) => !used.has(title.toLowerCase())).map((title) => (
          <button key={title} type="button" className="tf-btn tf-btn--secondary" disabled={full} onClick={() => add(title)}>
            <Plus aria-hidden /> {title}
          </button>
        ))}
        <button type="button" className="tf-btn tf-btn--ghost" disabled={full} onClick={() => add()}>
          <Plus aria-hidden /> Other section
        </button>
      </div>
    </div>
  );
}
