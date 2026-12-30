import { checkDeployment } from "./src/lib/deployment-environment";
import type { NextConfig } from "next";

checkDeployment(process.env);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    return [
      { source: "/owner", destination: "/dashboard/owner", permanent: false },
      { source: "/admin", destination: "/dashboard/owner", permanent: false },
      { source: "/dashboard/owner/affiliate", destination: "/dashboard/owner/affiliates", permanent: false },
    ];
  },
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
          const ancestorPattern = /^(?:\/|\/data\/?|\/data\/data\/?)$/;

          // Webpack accepts a RegExp or an array of strings, not an array
          // containing RegExp instances.
          const ignored =
            existingIgnored instanceof RegExp
              ? new RegExp(
                  `(?:${existingIgnored.source})|(?:${ancestorPattern.source})`,
                  existingIgnored.flags,
                )
              : Array.isArray(existingIgnored)
                ? [
                    ...existingIgnored.filter(
                      (pattern): pattern is string => typeof pattern === "string",
                    ),
                    ancestorPattern.source,
                  ]
                : existingIgnored
                  ? [String(existingIgnored), ancestorPattern.source]
                  : [ancestorPattern.source];

          // Next may freeze nested defaults; return a cloned object rather
          // than mutating config.watchOptions in place.
          return {
            ...config,
            // Termux's WASM-backed filesystem cannot reliably snapshot
            // dependency resolution for Webpack's persistent pack cache.
            // Keep normal Webpack caching on other platforms.
            cache: { type: "memory" },
            watchOptions: {
              ...config.watchOptions,
              ignored,
            },
          }
        },
      }
    : {}),
};

export default nextConfig;
