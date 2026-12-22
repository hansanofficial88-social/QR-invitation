import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Semua halaman bergantung pada sesi panitia (dinamis per user), jadi
  // Cache Components / partial prefetching dimatikan supaya sederhana.
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
