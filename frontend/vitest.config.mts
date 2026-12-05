import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// Unit and component tests (plan F9). Reports go to ../testing/reports/frontend.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    environment: "jsdom",
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/unit/setup.ts"],
    restoreMocks: true,
    coverage: {
      provider: "v8",
      include: ["src/features/reports/**", "src/features/auth/schemas.ts", "src/lib/**"],
      reporter: ["text-summary", "html", "json-summary"],
      reportsDirectory: "../testing/reports/frontend/coverage",
    },
  },
});
