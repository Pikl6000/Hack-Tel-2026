import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import type {
  AnnouncementsResponse,
  ClockResponse,
  EventFeedbackResponse,
  EventResponse,
  MaterialsResponse,
  MeResponse,
  PhotosResponse,
  RegistrationsResponse,
  SessionsResponse,
} from "@hacktel/shared";
import { BackendError, api } from "@/lib/api";
import { loadAdmin } from "@/lib/admin-context";

const loadEventDetails = cache(async (slug: string) => {
  try {
    return await api<EventResponse>(`/api/events/${encodeURIComponent(slug)}`);
  } catch (e) {
    if (e instanceof BackendError && e.status === 404) notFound();
    throw e;
  }
});

const loadSessions = cache(async (slug: string) =>
  (await api<SessionsResponse>(`/api/events/${encodeURIComponent(slug)}/sessions`)).sessions,
);

/** Everything a page needs about the event, fetched from the backend once per request. */
export const loadEvent = cache(async (slug: string) => {
  const encoded = encodeURIComponent(slug);
  const eventRes = await loadEventDetails(slug);
  const [sessions, { attendee }, clock] = await Promise.all([
    loadSessions(slug),
    api<MeResponse>(`/api/me?eventSlug=${encoded}`),
    api<ClockResponse>("/api/demo/clock"),
  ]);
  // Accounts are per event: the backend also resolves the same verified e-mail across events.
  const me = attendee?.eventId === eventRes.event.id ? attendee : null;
  const registrations = me
    ? (await api<RegistrationsResponse>(`/api/me/registrations?eventSlug=${encoded}`)).registrations
    : [];
  return {
    ...eventRes,
    sessions,
    me,
    registrations,
    now: new Date(clock.now),
    clockOverridden: clock.overridden,
  };
});

/** Event context plus platform admin state (`isOrganizer` is true for event organizers and platform admins). */
export const loadEventAccess = cache(async (slug: string) => {
  const [ctx, admin] = await Promise.all([loadEvent(slug), loadAdmin()]);
  const isOrganizer = (ctx.me?.role === "organizer" && ctx.me.eventId === ctx.event.id) || admin !== null;
  return { ...ctx, admin, isOrganizer };
});

export const loadAnnouncements = cache(async (slug: string) =>
  (await api<AnnouncementsResponse>(`/api/events/${encodeURIComponent(slug)}/announcements`)).announcements,
);

/** Organizer view: drafts and scheduled announcements included. */
export const loadAllAnnouncements = cache(async (slug: string) =>
  (await api<AnnouncementsResponse>(`/api/events/${encodeURIComponent(slug)}/announcements/all`)).announcements,
);

/** Public schedule and live updates for the venue display. */
export const loadDisplayEvent = cache(async (slug: string) => {
  const details = await loadEventDetails(slug);
  const [sessions, announcements, clock] = await Promise.all([
    loadSessions(slug),
    loadAnnouncements(slug),
    api<ClockResponse>("/api/demo/clock"),
  ]);
  return { ...details, sessions, announcements, clock };
});

export const loadPhotos = cache(async (slug: string) =>
  (await api<PhotosResponse>(`/api/events/${encodeURIComponent(slug)}/photos`)).photos,
);

/** Organizer view: published and hidden/flagged photos included (#29). */
export const loadAllPhotos = cache(async (slug: string) =>
  (await api<PhotosResponse>(`/api/events/${encodeURIComponent(slug)}/photos/all`)).photos,
);

/** Gallery response including retention `availableUntil` and `expired` flags (#126). */
export const loadPhotoGallery = cache(async (slug: string, isOrganizer = false) =>
  api<PhotosResponse>(`/api/events/${encodeURIComponent(slug)}/${isOrganizer ? "photos/all" : "photos"}`),
);

export const loadEventFeedback = cache(async (slug: string) =>
  api<EventFeedbackResponse>(`/api/events/${encodeURIComponent(slug)}/feedback`),
);

/** Presentations and other files of the event (#125). */
export const loadMaterials = cache(async (slug: string) =>
  (await api<MaterialsResponse>(`/api/events/${encodeURIComponent(slug)}/materials`)).materials,
);
