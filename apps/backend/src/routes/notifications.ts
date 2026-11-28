import { Hono } from "hono";
import type { NotificationsResponse } from "@hacktel/shared";
import { data } from "../data";
import { HttpError, requireAttendee } from "../lib/http";

/** Personal notifications of the signed-in attendee: /api/me/notifications */
export const notifications = new Hono();

notifications.get("/", async (c) => {
  const me = await requireAttendee(c);
  return c.json({ notifications: await data.listNotifications(me.id) } satisfies NotificationsResponse);
});

/** Closes a notification for good; it is never returned again. */
notifications.post("/:id/dismiss", async (c) => {
  const me = await requireAttendee(c);
  const ok = await data.dismissNotification(me.id, c.req.param("id"));
  if (!ok) throw new HttpError(404, "Notification not found");
  return c.json({ ok: true });
});
