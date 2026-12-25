import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    clearMocks: true,
    restoreMocks: true,
    // Reuse one lightweight worker on constrained Android/Termux environments.
    // Forked workers can fail during startup on devices with tight process limits.
    pool: "threads",
    fileParallelism: false,
    minWorkers: 1,
    maxWorkers: 1,
  },
});
