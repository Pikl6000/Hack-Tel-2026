/**
 * Ask the AI assistant from the terminal, without the UI (dev only):
 *   npm run ai:ask -w @hacktel/backend -- "What's on now?" "Kde je Room Beta?"
 * Reads AI_* from the root .env (the same file docker compose uses).
 * Runs the real POST /api/chat in-process as jana@techforward.example;
 * all questions of one call share one chat session (like follow-ups in the app).
 * Env: ASK_AT = demo clock (default 12 May 2027 10:40), ASK_EMAIL = attendee,
 *      DATABASE_URL = Postgres with pgvector (default: dev compose on localhost:5433).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.DATABASE_URL ??= "postgres://hacktel:hacktel@localhost:5433/hacktel";
// A throwaway copy of the demo data, so asking never changes your local MockStore.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hacktel-ask-"));

const questions = process.argv.slice(2);
if (!questions.length) {
  console.error('Usage: npm run ai:ask -w @hacktel/backend -- "your question" ["another question"]');
  process.exit(1);
}

const { authenticatedCookie } = await import("../helpers/auth");
const { app } = await import("../../src/app");
const { ensureIndexed } = await import("../../src/ai/indexer");
const { data } = await import("../../src/data");

const cookie = await authenticatedCookie(process.env.ASK_EMAIL ?? "jana@techforward.example");
const clock = `ba_now=${encodeURIComponent(process.env.ASK_AT ?? "2027-05-12T10:40:00+02:00")}`;
for (const event of await data.listEvents()) await ensureIndexed(event.id);

let sessionId: string | undefined;
for (const message of questions) {
  const started = Date.now();
  const res = await app.request("http://local/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `${cookie}; ${clock}` },
    body: JSON.stringify({ sessionId, message }),
  });
  const body = (await res.json()) as { sessionId?: string; text?: string; cards?: { type: string; id?: string; title?: string; data: { title?: string; name?: string } }[]; error?: string };
  console.log(`\n> ${message}   [${res.status}, ${((Date.now() - started) / 1000).toFixed(1)} s]\n`);
  console.log(body.text ?? body.error);
  for (const c of body.cards ?? []) console.log(`  [${c.type}] ${c.data.title ?? c.data.name ?? ""} (${c.id ?? c.title})`);
  sessionId = body.sessionId ?? sessionId;
}
fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
process.exit(0);
