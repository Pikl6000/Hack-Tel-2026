import { getRequestListener } from "@hono/node-server";
import { app } from "./app";

// Vercel Function entry point (built by tsup.vercel.config.ts).
// Locally and in Docker, src/index.ts starts the Node server instead.
export default getRequestListener(app.fetch);
