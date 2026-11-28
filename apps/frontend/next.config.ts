import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server build for Docker (apps/frontend/.next/standalone).
  output: "standalone",
  // Monorepo: trace files from the repo root so workspace packages are included.
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  // The shared package ships TypeScript source.
  transpilePackages: ["@hacktel/shared"],
  async headers() {
    return [{
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Service-Worker-Allowed", value: "/" },
      ],
    }];
  },
  // /api/* is proxied to the backend by src/app/api/[...path]/route.ts (BACKEND_URL at runtime).
};

export default nextConfig;
