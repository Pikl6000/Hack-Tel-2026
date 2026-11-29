import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { HttpError } from "./lib/http";
import { auth, me } from "./routes/auth";
import { registrations } from "./routes/registrations";
import { notifications } from "./routes/notifications";
import { events } from "./routes/events";
import { sessions } from "./routes/sessions";
import { stream } from "./routes/stream";
import { calendar, demo, photos } from "./routes/misc";
import { eventMaterials, materials } from "./routes/materials";
import { admin } from "./routes/admin";
import { editor } from "./routes/editor";
import { tiles } from "./routes/tiles";
import { chat } from "./routes/chat";
import { ai } from "./routes/ai";
import { photoCheck } from "./routes/photo-check";
import { eventChat, eventEditChat } from "./routes/event-chat";

export const app = new Hono();

app.use("*", logger());
// The frontend normally proxies /api/* (same origin), CORS is for direct calls
// e.g. from a Teams tab or a separately hosted frontend.
app.use(
  "/api/*",
  cors({
    origin: (process.env.FRONTEND_URL?.trim() || "http://localhost:3000").split(",").map((o) => o.trim()),
    credentials: true,
  }),
);

app.get("/health", (c) => c.json({ ok: true }));

const api = new Hono();
api.route("/auth", auth);
api.route("/me/registrations", registrations);
api.route("/me/notifications", notifications);
api.route("/me", me);
api.route("/events", events);
api.route("/events", eventMaterials);
api.route("/events", editor);
api.route("/events", stream);
api.route("/sessions", sessions);
api.route("/photos", photos);
api.route("/materials", materials);
api.route("/calendar", calendar);
api.route("/demo", demo);
api.route("/admin", admin);
api.route("/tiles", tiles);
api.route("/chat", chat);
api.route("/ai", ai);
api.route("/admin/ai/event-chat", eventChat);
api.route("/events", eventEditChat);
api.route("/", photoCheck);
app.route("/api", api);

app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message, details: err.details }, err.status);
  console.error(err);
  return c.json({ error: "Internal server error" }, 500);
});
