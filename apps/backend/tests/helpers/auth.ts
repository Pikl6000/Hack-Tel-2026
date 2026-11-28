import { Hono } from "hono";

/** Seed a verified identity for non-auth route tests; the auth suite exercises SMTP/token verification. */
export async function authenticatedCookie(email: string, at?: string): Promise<string> {
  const { data } = await import("../../src/data");
  const { issueSession } = await import("../../src/lib/magic-link");
  const event = (await data.listEvents())[0];
  const attendee = await data.getAttendeeByEmail(event.id, email);
  if (!attendee) throw new Error(`Missing test attendee: ${email}`);
  return seedSession({ kind: "attendee", id: attendee.id }, at);
}

/** Same, for the separate platform-admin session cookie (`ba_admin`). */
export async function adminCookie(at?: string): Promise<string> {
  const { data } = await import("../../src/data");
  const admin = await data.getAdminByEmail("admin@techforward.example");
  if (!admin) throw new Error("Missing seeded platform admin");
  return seedSession({ kind: "admin", id: admin.id }, at);
}

async function seedSession(identity: { kind: "attendee" | "admin"; id: string }, at?: string): Promise<string> {
  const { issueSession } = await import("../../src/lib/magic-link");
  const fixture = new Hono().post("/", async (c) => {
    await issueSession(c, identity);
    return c.json({ ok: true });
  });
  const res = await fixture.request("http://fixture/", {
    method: "POST", headers: at ? { cookie: `ba_now=${encodeURIComponent(at)}` } : {},
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!res.ok || !cookie) throw new Error("Could not seed test session");
  return cookie;
}
