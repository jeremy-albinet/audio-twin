import type { NextConfig } from "next";
import { version } from "./package.json";

// Shown in the header ("v0.2.0 · 1a2b3c4") so we can tell which build is live.
const commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "";

const nextConfig: NextConfig = {
  env: {
    APP_VERSION: version,
    APP_COMMIT: commit,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Reads its data file from disk at runtime, so keep it out of the bundle.
  serverExternalPackages: ["all-the-cities"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
