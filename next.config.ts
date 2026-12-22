import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Allow isolated development-only preview acceptance beside the production build.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
};

export default nextConfig;
