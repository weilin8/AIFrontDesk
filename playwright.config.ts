import { defineConfig, devices } from "@playwright/test";

const origin = "http://127.0.0.1:4180";
const fixture = "http://127.0.0.1:4181";

export default defineConfig({
  testDir: "tests/e2e",
  webServer: [
    {
      command: "node tests/support/hours-provider.ts",
      url: fixture + "/ready",
      reuseExistingServer: false,
    },
    {
      command: "npm run start -- --hostname 127.0.0.1 --port 4180",
      url: origin + "/api/health",
      reuseExistingServer: false,
      env: {
        DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
        AI_GATEWAY_API_KEY: "browser-test-fixture",
        AI_GATEWAY_MODEL: "test-hours-model",
        AI_GATEWAY_BASE_URL: fixture + "/v1",
        DESK_DEMO_CLOCK: "2027-11-10T18:00:00.000Z",
      },
    },
  ],
  use: { baseURL: origin },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
