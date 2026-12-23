import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Allow isolated development-only preview acceptance beside the production build.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // Android/Termux cannot traverse protected ancestors during Watchpack's initial scan.
  // Ignore only those exact ancestors; the repository directory remains watched.
  ...(process.env.NODE_ENV === "development" &&
  (Boolean(process.env.TERMUX_VERSION) ||
    process.env.PREFIX?.startsWith("/data/data/com.termux"))
    ? {
        webpack(config) {
          const existingIgnored = config.watchOptions?.ignored;
          const ignored = Array.isArray(existingIgnored)
            ? existingIgnored
            : existingIgnored
              ? [existingIgnored]
              : [];
          // Next may freeze nested defaults; return a cloned object rather
          // than mutating config.watchOptions in place.
          return {
            ...config,
            watchOptions: {
              ...config.watchOptions,
              ignored: [
                ...ignored,
                /^(?:\/|\/data\/?|\/data\/data\/?)$/,
              ],
            },
          };
        },
      }
    : {}),
};

export default nextConfig;
