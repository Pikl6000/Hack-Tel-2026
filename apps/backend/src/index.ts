import { serve } from "@hono/node-server";
import { ZodError } from "zod";
import { describeEnvProblems, parseEnv, type Env } from "./lib/env";

// Fail fast, and before anything else is imported: `./app` opens the data adapter on import, so a
// mistyped variable would otherwise surface as a confusing error from inside storage. The dynamic
// import also makes `DATA_PROVIDER=graph` without Azure credentials list the missing variables
// instead of stopping at "GraphStore is not implemented yet".
let env: Env;
try {
  env = parseEnv();
} catch (error) {
  if (!(error instanceof ZodError)) throw error;
  console.error("Invalid environment configuration:");
  for (const problem of describeEnvProblems(error)) console.error(`  - ${problem}`);
  console.error("See apps/backend/.env.example.");
  process.exit(1);
}

const [{ app }, { startIndexing }, { startPhotoRetentionSweep }] = await Promise.all([
  import("./app"),
  import("./ai/indexer"),
  import("./lib/photo-retention"),
]);

// API_PORT (not PORT) so it never collides with the frontend's PORT in a shared shell.
// On a hosting platform that injects PORT, set API_PORT=$PORT.
serve({ fetch: app.fetch, port: env.API_PORT }, (info) => {
  console.log(`API listening on http://localhost:${info.port}  (DATA_PROVIDER=${env.DATA_PROVIDER})`);
});

// Embeds slide text and session descriptions into pgvector in the background (#23).
void startIndexing();
startPhotoRetentionSweep();
