import { Hono } from "hono";
import type { NotificationsResponse } from "@hacktel/shared";
import { data } from "../data";
import { HttpError, currentAttendeeForEvent, requireAttendee } from "../lib/http";

/** Personal notifications of the signed-in attendee: /api/me/notifications */
export const notifications = new Hono();

notifications.get("/", async (c) => {
  const base = await requireAttendee(c);
  const slug = c.req.query("eventSlug");
  let me = base;
  if (slug) {
    const event = await data.getEvent(slug);
    if (!event) return c.json({ notifications: [] } satisfies NotificationsResponse);
    const resolved = await currentAttendeeForEvent(c, event.id);
    if (!resolved) return c.json({ notifications: [] } satisfies NotificationsResponse);
    me = resolved;
  }
  return c.json({ notifications: await data.listNotifications(me.id) } satisfies NotificationsResponse);
});

/** Closes a notification for good; it is never returned again. */
notifications.post("/:id/dismiss", async (c) => {
  const base = await requireAttendee(c);
  const slug = c.req.query("eventSlug");
  let me = base;
  if (slug) {
    const event = await data.getEvent(slug);
    if (event) {
      const resolved = await currentAttendeeForEvent(c, event.id);
      if (resolved) me = resolved;
    }
  }
  const ok = await data.dismissNotification(me.id, c.req.param("id"));
  if (!ok) throw new HttpError(404, "Notification not found");
  return c.json({ ok: true });
});
