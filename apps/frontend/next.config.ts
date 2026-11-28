import type { NextConfig } from "next";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  // The shared package ships TypeScript source.
  transpilePackages: ["@hacktel/shared"],
  // Browser calls /api/* on the frontend origin → proxied to the backend.
  // Same origin = the session cookie just works, no CORS needed.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${BACKEND_URL}/api/:path*` }];
  },
};

export default nextConfig;
