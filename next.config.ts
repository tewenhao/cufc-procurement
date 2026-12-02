import type { NextConfig } from "next";

// Cache Components is off on purpose: every page in this app is per-user and
// read at request time, so the classic dynamic rendering model is simpler.
const nextConfig: NextConfig = {
  experimental: {
    // Price list spreadsheets are uploaded through a server action.
    serverActions: { bodySizeLimit: "6mb" },
  },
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
