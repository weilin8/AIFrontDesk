import { defineConfig } from "@playwright/test";

const baseURL = process.env.DESK_PREVIEW_SMOKE_URL;
if (!baseURL) throw new Error("Set DESK_PREVIEW_SMOKE_URL to the synthetic Preview URL");

export default defineConfig({
  testDir: "tests/preview",
  workers: 1,
  use: { baseURL },
});
