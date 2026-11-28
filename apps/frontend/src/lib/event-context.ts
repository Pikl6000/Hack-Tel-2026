import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import type {
  AnnouncementsResponse,
  ClockResponse,
  EventFeedbackResponse,
  EventResponse,
  MeResponse,
  PhotosResponse,
  RegistrationsResponse,
  SessionsResponse,
} from "@hacktel/shared";
import { BackendError, api } from "@/lib/api";

/** Everything a page needs about the event, fetched from the backend once per request. */
export const loadEvent = cache(async (slug: string) => {
  const s = encodeURIComponent(slug);
  let eventRes: EventResponse;
  try {
    eventRes = await api<EventResponse>(`/api/events/${s}`);
  } catch (e) {
    if (e instanceof BackendError && e.status === 404) notFound();
    throw e;
  }
  const [{ sessions }, { attendee: me }, clock] = await Promise.all([
    api<SessionsResponse>(`/api/events/${s}/sessions`),
    api<MeResponse>("/api/me"),
    api<ClockResponse>("/api/demo/clock"),
  ]);
  const registrations = me ? (await api<RegistrationsResponse>("/api/me/registrations")).registrations : [];
  return {
    ...eventRes,
    sessions,
    me,
    registrations,
    now: new Date(clock.now),
    clockOverridden: clock.overridden,
  };
});

export const loadAnnouncements = cache(async (slug: string) =>
  (await api<AnnouncementsResponse>(`/api/events/${encodeURIComponent(slug)}/announcements`)).announcements,
);

export const loadPhotos = cache(async (slug: string) =>
  (await api<PhotosResponse>(`/api/events/${encodeURIComponent(slug)}/photos`)).photos,
);

export const loadEventFeedback = cache(async (slug: string) =>
  api<EventFeedbackResponse>(`/api/events/${encodeURIComponent(slug)}/feedback`),
);
