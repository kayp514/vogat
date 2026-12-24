import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path("."),
      // Throws outside a React server build.
      "server-only": path("./test/server-only.ts"),
    },
  },
  test: { include: ["test/**/*.test.ts"] },
});
