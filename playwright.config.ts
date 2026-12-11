import { defineConfig, devices } from "@playwright/test";
import { browserDemoClock, browserDemoSecret, localDemoOrigin } from "./tests/support/browser-profiles.ts";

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
      },
    },
    {
      command: "npm run start -- --hostname 127.0.0.1 --port 4185",
      url: "http://127.0.0.1:4185/api/health",
      reuseExistingServer: false,
      env: {
        NODE_OPTIONS: "--import=./tests/support/mock-vercel-protection.ts",
        DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_URL: "desk-preview.vercel.app",
        VERCEL_PROJECT_ID: "prj_demo_fixture",
        DESK_HOSTED_DEMO_PROJECT_ID: "prj_demo_fixture",
        DESK_HOSTED_DEMO_STABLE_HOST: "demo.desk.test",
        DESK_HOSTED_DEMO_SECRET: "test-hosted-profile-secret-fixture-only",
      },
    },
    {
      command: "node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 4184",
      url: localDemoOrigin + "/api/health",
      reuseExistingServer: false,
      env: {
        DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
        DESK_LOCAL_DEMO_PORT: "4184",
        DESK_LOCAL_DEMO_DIST_DIR: ".context/local-demo-test-next",
        DESK_LOCAL_DEMO_SECRET: browserDemoSecret,
        DESK_DEMO_CLOCK: browserDemoClock,
        AI_GATEWAY_API_KEY: "browser-test-fixture",
        AI_GATEWAY_MODEL: "test-hours-model",
        AI_GATEWAY_BASE_URL: fixture + "/v1",
      },
    },
  ],
  use: { baseURL: localDemoOrigin },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
