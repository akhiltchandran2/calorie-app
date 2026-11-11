import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Baked into the client bundle; /api/version reports the live deploy's value.
  // Vercel sets VERCEL_GIT_COMMIT_SHA on every Git deploy.
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" },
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
