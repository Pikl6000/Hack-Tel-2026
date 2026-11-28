import { Hono } from "hono";

/** Seed a verified identity for non-auth route tests; the auth suite exercises SMTP/token verification. */
export async function authenticatedCookie(email: string, at?: string): Promise<string> {
  const { data } = await import("../../src/data");
  const { issueSession } = await import("../../src/lib/magic-link");
  const event = (await data.listEvents())[0];
  const attendee = await data.getAttendeeByEmail(event.id, email);
  if (!attendee) throw new Error(`Missing test attendee: ${email}`);
  const fixture = new Hono().post("/", async (c) => {
    await issueSession(c, { kind: "attendee", id: attendee.id });
    return c.json({ ok: true });
  });
  const res = await fixture.request("http://fixture/", {
    method: "POST", headers: at ? { cookie: `ba_now=${encodeURIComponent(at)}` } : {},
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!res.ok || !cookie) throw new Error("Could not seed test session");
  return cookie;
}
