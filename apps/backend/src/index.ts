import { serve } from "@hono/node-server";
import { app } from "./app";

// API_PORT (not PORT) so it never collides with the frontend's PORT in a shared shell.
// On a hosting platform that injects PORT, set API_PORT=$PORT.
const port = Number(process.env.API_PORT ?? 4000);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`API listening on http://localhost:${info.port}  (DATA_PROVIDER=${process.env.DATA_PROVIDER ?? "mock"})`);
});
