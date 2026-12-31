import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export", // plain files in out/, for any static host
  images: { unoptimized: true }, // a static host cannot resize; the images are already WebP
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
