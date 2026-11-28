import fs from "node:fs";
import { defineConfig } from "tsup";

// Builds the API as one Vercel Function using the Build Output API
// (https://vercel.com/docs/build-output-api). Same bundling as tsup.config.ts,
// so the workspace package and npm deps are inlined and no node_modules are needed.
const out = ".vercel/output";
const fn = `${out}/functions/index.func`;

export default defineConfig({
  entry: { index: "src/vercel.ts" },
  outDir: fn,
  outExtension: () => ({ js: ".mjs" }),
  format: ["esm"],
  target: "node22",
  platform: "node",
  clean: true,
  noExternal: [/.*/],
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  async onSuccess() {
    fs.writeFileSync(
      `${fn}/.vc-config.json`,
      JSON.stringify({ runtime: "nodejs24.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, supportsResponseStreaming: true }),
    );
    // Every path goes to the single function; Hono does the routing.
    fs.writeFileSync(`${out}/config.json`, JSON.stringify({ version: 3, routes: [{ src: "/(.*)", dest: "/index" }] }));
  },
});
