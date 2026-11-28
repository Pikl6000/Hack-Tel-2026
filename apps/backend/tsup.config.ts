import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node22",
  platform: "node",
  clean: true,
  // Bundle everything (workspace package + npm deps) into one file, except sharp:
  // it loads a native libvips binary, so the production image ships it in node_modules.
  noExternal: [/^(?!sharp$).*/],
  external: ["sharp"],
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});
