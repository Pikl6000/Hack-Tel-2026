"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MapPin, MapPinOff, Plus, Save } from "lucide-react";
import { DEFAULT_PHOTO_RETENTION_DAYS, type EventConfig, isoToZoned, zonedToIso } from "@hacktel/shared";
import { Field, fieldErrors, inputClass, textareaClass } from "./fields";
import { type InfoSection, InfoSectionsEditor, remapSectionErrors, toSections } from "./info-sections";

const DEFAULT_COLOR = "#e20074";
const DEFAULT_TZ = "Europe/Bratislava";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

function initialState(event?: EventConfig) {
  const tz = event?.timezone ?? DEFAULT_TZ;
  const start = event ? isoToZoned(event.start, tz) : { date: "", time: "09:00" };
  const end = event ? isoToZoned(event.end, tz) : { date: "", time: "17:00" };
  return {
    name: event?.name ?? "",
    slug: event?.slug ?? "",
    tagline: event?.tagline ?? "",
    description: event?.description ?? "",
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    timezone: tz,
    venueName: event?.venue.name ?? "",
    venueAddress: event?.venue.address ?? "",
    venueLat: event?.venue.lat !== undefined ? String(event.venue.lat) : "",
    venueLng: event?.venue.lng !== undefined ? String(event.venue.lng) : "",
    mapUrl: event?.venue.mapUrl ?? "",
    brandColor: event?.brandColor ?? DEFAULT_COLOR,
    logoUrl: event?.logoUrl ?? "",
    languages: (event?.languages ?? ["EN"]).join(", "),
    wifiSsid: event?.wifi?.ssid ?? "",
    wifiPassword: event?.wifi?.password ?? "",
    photoRetentionDays: String(event?.photoRetentionDays ?? DEFAULT_PHOTO_RETENTION_DAYS),
  };
}

/** Where the saved event's map pin is, so the admin can check it without leaving the form. */
function PinStatus({ lat, lng, hasAddress }: { lat?: number; lng?: number; hasAddress: boolean }) {
  if (lat === undefined || lng === undefined) {
    return (
      <p className="text-[13px] text-tf-text-2" role="status">
        <MapPinOff className="mr-1 inline size-4 align-[-3px]" aria-hidden />
        {hasAddress ? "No map pin yet: the address was not found." : "No map pin yet. Add an address and save."}
      </p>
    );
  }
  return (
    <p className="text-[13px] text-tf-text-2" role="status">
      <MapPin className="mr-1 inline size-4 align-[-3px]" aria-hidden />
      Map pin at {lat.toFixed(5)}, {lng.toFixed(5)}.{" "}
      <a
        className="tf-link"
        href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`}
        target="_blank"
        rel="noreferrer"
      >
        Check it on the map
      </a>
    </p>
  );
}

/** Create (no `event`) or edit an event's core settings and branding. */
export function EventForm({ event }: { event?: EventConfig }) {
  const router = useRouter();
  const editing = Boolean(event);
  const [f, setF] = useState(() => initialState(event));
  const [slugTouched, setSlugTouched] = useState(editing);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sections, setSections] = useState(() => toSections(event?.info));
  // New events default to the organizer's own zone (after hydration, so server and client HTML match).
  useEffect(() => {
    if (editing) return;
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (local) setF((prev) => (prev.timezone === DEFAULT_TZ ? { ...prev, timezone: local } : prev));
  }, [editing]);
  const zones = useMemo(() => {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return [];
    }
  }, []);

  const set = (key: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const value = e.target.value;
    setF((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "name" && !slugTouched) next.slug = slugify(value);
      // A one-day event is the common case: keep the end date in step until it is changed.
      if (key === "startDate" && (!prev.endDate || prev.endDate === prev.startDate)) next.endDate = value;
      return next;
    });
  };

  const err = (key: string) => errors[key];
  const aria = (key: string, id: string) => ({
    "aria-invalid": err(key) ? true : undefined,
    "aria-describedby": err(key) ? `${id}-error` : `${id}-hint`,
  });

  function updateSections(next: InfoSection[]) {
    setErrors((prev) => remapSectionErrors(sections, next, prev));
    setSections(next);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!f.startDate || !f.startTime) local.start = "Pick a start date and time";
    if (!f.endDate || !f.endTime) local.end = "Pick an end date and time";
    const latRaw = f.venueLat.trim();
    const lngRaw = f.venueLng.trim();
    let lat: number | undefined;
    let lng: number | undefined;
    if (latRaw || lngRaw) {
      if (!latRaw || !lngRaw) {
        local["venue.lat"] = "Provide both latitude and longitude";
      } else {
        const parsedLat = Number(latRaw);
        const parsedLng = Number(lngRaw);
        if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
          local["venue.lat"] = "Latitude must be between -90 and 90";
        }
        if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
          local["venue.lng"] = "Longitude must be between -180 and 180";
        }
        lat = parsedLat;
        lng = parsedLng;
      }
    }
    if (!f.wifiSsid.trim() && f.wifiPassword.trim()) local["wifi.ssid"] = "Name the network the password belongs to";
    const retentionRaw = f.photoRetentionDays.trim();
    const retentionDays = retentionRaw === "" ? DEFAULT_PHOTO_RETENTION_DAYS : Number(retentionRaw);
    if (!Number.isInteger(retentionDays) || retentionDays < 0 || retentionDays > 3650) {
      local.photoRetentionDays = "Enter whole days between 0 and 3650";
    }
    // Drop empty rows first, so server errors (info.<index>) point at the rows the admin sees.
    const filled = sections.filter((s) => s.title.trim() || s.body.trim());
    if (filled.length !== sections.length) setSections(filled);
    if (Object.keys(local).length) return setErrors(local);

    let start: string, end: string;
    try {
      start = zonedToIso(f.startDate, f.startTime, f.timezone);
      end = zonedToIso(f.endDate, f.endTime, f.timezone);
    } catch {
      return setErrors({ timezone: "Unknown time zone" });
    }

    const payload = {
      ...(editing ? {} : { slug: f.slug }),
      name: f.name,
      tagline: f.tagline,
      description: f.description,
      start,
      end,
      timezone: f.timezone,
      venue: {
        name: f.venueName,
        address: f.venueAddress,
        ...(lat !== undefined ? { lat } : {}),
        ...(lng !== undefined ? { lng } : {}),
        placeQuery: event?.venue.placeQuery,
        mapUrl: f.mapUrl,
        floorPlanUrl: event?.venue.floorPlanUrl,
      },
      brandColor: f.brandColor,
      logoUrl: f.logoUrl,
      languages: f.languages
        .split(/[,\s]+/)
        .map((l) => l.trim().toUpperCase())
        .filter(Boolean),
      wifi: f.wifiSsid.trim() ? { ssid: f.wifiSsid, password: f.wifiPassword } : null,
      // Half-filled rows go to the server and come back as field errors.
      info: filled.map(({ title, body }) => ({ title, body })),
      photoRetentionDays: retentionDays,
    };

    setBusy(true);
    setErrors({});
    try {
      const res = await fetch(editing ? `/api/admin/events/${event!.slug}` : "/api/admin/events", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) {
        const fields = fieldErrors(body);
        if (res.status === 409) fields.slug = body.error;
        setErrors(fields);
        toast.error(res.status === 422 ? "Check the highlighted fields" : body.error);
        return;
      }
      const saved = body.event as EventConfig;
      const pinMissing = Boolean(saved.venue.address) && saved.venue.lat === undefined;
      // The server only changes coordinates when it looked them up from the address.
      const pinFromAddress = saved.venue.lat !== undefined && (saved.venue.lat !== lat || saved.venue.lng !== lng);
      const savedLabel = editing ? "Event saved" : `${saved.name} created`;
      if (pinMissing) toast.warning(`${savedLabel}, but the address was not found on the map. Check it, or set the pin under “Adjust the map pin”.`);
      if (editing) {
        // Show what the server stored, e.g. coordinates looked up from the address.
        setF(initialState(saved));
        setSections(toSections(saved.info));
        if (!pinMissing) toast.success(pinFromAddress ? "Event saved. Map pin placed from the address." : "Event saved");
        router.refresh();
      } else {
        if (!pinMissing) toast.success(`${saved.name} created. Next: add rooms and sessions.`);
        router.push(`/admin/events/${body.event.slug}`);
        router.refresh();
      }
    } catch {
      toast.error("Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-lg font-bold">Basics</legend>
        <Field id="ev-name" label="Event name" error={err("name")}>
          <input id="ev-name" required maxLength={120} value={f.name} onChange={set("name")} className={inputClass} {...aria("name", "ev-name")} />
        </Field>
        <Field
          id="ev-slug"
          label="Web address"
          error={err("slug")}
          hint={editing ? "The address cannot change once the event exists." : "Lowercase letters, digits and dashes."}
        >
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-[15px] text-tf-text-3">/e/</span>
            <input
              id="ev-slug"
              required
              disabled={editing}
              maxLength={60}
              value={f.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set("slug")(e);
              }}
              className={`${inputClass} disabled:bg-tf-sunken disabled:text-tf-text-2`}
              {...aria("slug", "ev-slug")}
            />
          </div>
        </Field>
        <Field id="ev-tagline" label="Tagline" error={err("tagline")} hint="One line under the event name.">
          <input id="ev-tagline" maxLength={200} value={f.tagline} onChange={set("tagline")} className={inputClass} {...aria("tagline", "ev-tagline")} />
        </Field>
        <Field id="ev-description" label="Description" error={err("description")}>
          <textarea id="ev-description" rows={4} maxLength={5000} value={f.description} onChange={set("description")} className={textareaClass} />
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-lg font-bold">Date &amp; time</legend>
        <div className="grid grid-cols-2 gap-3">
          <Field id="ev-start-date" label="Starts" error={err("start")}>
            <input id="ev-start-date" type="date" required value={f.startDate} onChange={set("startDate")} className={inputClass} {...aria("start", "ev-start-date")} />
          </Field>
          <Field id="ev-start-time" label="Start time">
            <input id="ev-start-time" type="time" required value={f.startTime} onChange={set("startTime")} className={inputClass} />
          </Field>
          <Field id="ev-end-date" label="Ends" error={err("end")}>
            <input id="ev-end-date" type="date" required value={f.endDate} onChange={set("endDate")} className={inputClass} {...aria("end", "ev-end-date")} />
          </Field>
          <Field id="ev-end-time" label="End time">
            <input id="ev-end-time" type="time" required value={f.endTime} onChange={set("endTime")} className={inputClass} />
          </Field>
        </div>
        <Field id="ev-tz" label="Time zone" error={err("timezone")} hint="Times on the agenda are shown in this zone.">
          <input id="ev-tz" list="ev-tz-list" required value={f.timezone} onChange={set("timezone")} className={inputClass} {...aria("timezone", "ev-tz")} />
          <datalist id="ev-tz-list">
            {zones.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-lg font-bold">Venue</legend>
        <Field id="ev-venue" label="Venue name" error={err("venue.name")}>
          <input id="ev-venue" required maxLength={120} value={f.venueName} onChange={set("venueName")} className={inputClass} {...aria("venue.name", "ev-venue")} />
        </Field>
        <Field id="ev-address" label="Address" error={err("venue.address")} hint="Street, city and country. The map pin is placed from it when you save.">
          <input id="ev-address" maxLength={300} value={f.venueAddress} onChange={set("venueAddress")} className={inputClass} {...aria("venue.address", "ev-address")} />
        </Field>
        {event && <PinStatus lat={event.venue.lat} lng={event.venue.lng} hasAddress={Boolean(event.venue.address)} />}
        <details className="group rounded-[12px] border border-tf-line px-3.5 py-2" open={Boolean(err("venue.lat") || err("venue.lng"))}>
          <summary className="flex min-h-10 cursor-pointer items-center text-sm font-bold">Adjust the map pin</summary>
          <div className="flex flex-col gap-4 pt-2 pb-2">
            <p className="text-[13px] text-tf-text-2">
              Only needed when the address is not found or the pin lands in the wrong place. Clear both fields to place the pin from the address again.
            </p>
            <div className="grid gap-4 min-[640px]:grid-cols-2">
              <Field id="ev-lat" label="Latitude" error={err("venue.lat")} hint="e.g. 48.1419">
                <input id="ev-lat" type="number" step="any" min={-90} max={90} value={f.venueLat} onChange={set("venueLat")} className={inputClass} {...aria("venue.lat", "ev-lat")} />
              </Field>
              <Field id="ev-lng" label="Longitude" error={err("venue.lng")} hint="e.g. 17.0906">
                <input id="ev-lng" type="number" step="any" min={-180} max={180} value={f.venueLng} onChange={set("venueLng")} className={inputClass} {...aria("venue.lng", "ev-lng")} />
              </Field>
            </div>
          </div>
        </details>
        <Field id="ev-map" label="Map link" error={err("venue.mapUrl")} hint="Optional custom override link.">
          <input id="ev-map" type="url" maxLength={500} value={f.mapUrl} onChange={set("mapUrl")} className={inputClass} {...aria("venue.mapUrl", "ev-map")} />
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-lg font-bold">Practical info</legend>
        <div className="grid gap-4 min-[640px]:grid-cols-2">
          <Field id="ev-wifi" label="Wi-Fi network" error={err("wifi.ssid")} hint="Optional. Leave empty to hide the Wi-Fi card.">
            <input id="ev-wifi" maxLength={64} autoComplete="off" value={f.wifiSsid} onChange={set("wifiSsid")} className={inputClass} {...aria("wifi.ssid", "ev-wifi")} />
          </Field>
          <Field id="ev-wifi-pass" label="Wi-Fi password" error={err("wifi.password")} hint="Attendees can copy it with one tap.">
            <input id="ev-wifi-pass" maxLength={128} autoComplete="off" value={f.wifiPassword} onChange={set("wifiPassword")} className={inputClass} {...aria("wifi.password", "ev-wifi-pass")} />
          </Field>
        </div>
        <InfoSectionsEditor sections={sections} onChange={updateSections} errors={errors} />
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-lg font-bold">Photos</legend>
        <Field
          id="ev-retention"
          label="Photo retention (days)"
          error={err("photoRetentionDays")}
          hint="Days after the event ends before gallery photos expire and their files are deleted (0 = right after the event ends)."
        >
          <input
            id="ev-retention"
            type="number"
            min={0}
            max={3650}
            step={1}
            required
            value={f.photoRetentionDays}
            onChange={set("photoRetentionDays")}
            className={inputClass}
            {...aria("photoRetentionDays", "ev-retention")}
          />
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-lg font-bold">Branding &amp; languages</legend>
        <Field id="ev-color" label="Accent colour" error={err("brandColor")} hint="Buttons, highlights and the logo tile. White text must stay readable on it.">
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label="Pick accent colour"
              value={/^#[0-9a-f]{6}$/i.test(f.brandColor) ? f.brandColor : DEFAULT_COLOR}
              onChange={set("brandColor")}
              className="h-12 w-14 shrink-0 cursor-pointer rounded-[12px] border-[1.5px] border-tf-line-strong bg-tf-surface p-1"
            />
            <input id="ev-color" value={f.brandColor} onChange={set("brandColor")} className={inputClass} {...aria("brandColor", "ev-color")} />
            <span
              className="inline-flex h-12 shrink-0 items-center rounded-[12px] px-4 text-sm font-bold text-white"
              style={{ background: /^#[0-9a-f]{6}$/i.test(f.brandColor) ? f.brandColor : DEFAULT_COLOR }}
              aria-hidden
            >
              Preview
            </span>
          </div>
        </Field>
        <Field id="ev-logo" label="Logo URL" error={err("logoUrl")} hint="Optional square image. Without it the logo shows the event’s initials.">
          <input id="ev-logo" type="url" maxLength={500} value={f.logoUrl} onChange={set("logoUrl")} className={inputClass} {...aria("logoUrl", "ev-logo")} />
        </Field>
        <Field id="ev-langs" label="Languages" error={err("languages")} hint="Comma separated, e.g. EN, SK.">
          <input id="ev-langs" value={f.languages} onChange={set("languages")} className={inputClass} {...aria("languages", "ev-langs")} />
        </Field>
      </fieldset>

      <button type="submit" className="tf-btn tf-btn--primary tf-btn--lg tf-btn--block" disabled={busy}>
        {editing ? <Save aria-hidden /> : <Plus aria-hidden />}
        {busy ? "Saving…" : editing ? "Save changes" : "Create event"}
      </button>
    </form>
  );
}
