import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["app/api/**/*.ts", "src/**/*.ts"],
      thresholds: {
        lines: 80,
        branches: 80,
        "src/**/{safety,authorization,action-guards}/**/*.ts": { branches: 90, perFile: true },
      },
    },
  },
});
