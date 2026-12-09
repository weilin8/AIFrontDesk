import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["tests/gates/fixtures/failing.test.ts"] } });
