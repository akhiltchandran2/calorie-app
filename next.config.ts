import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Baked into the client bundle; /api/version reports the live deploy's value.
  // Vercel sets VERCEL_GIT_COMMIT_SHA on every Git deploy; Cloud Build passes COMMIT_SHA.
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA || process.env.COMMIT_SHA || "dev" },
  // A self-contained server for the Cloud Run image (see Dockerfile). Vercel builds its own way.
  output: process.env.VERCEL ? undefined : "standalone",
  cacheComponents: true,
  partialPrefetching: true,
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
