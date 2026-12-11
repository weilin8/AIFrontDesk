import { defineConfig, devices } from "@playwright/test";
import { browserDemoClock, browserDemoSecret, localDemoOrigin, unavailableDemoOrigin } from "./tests/support/browser-profiles.ts";

const origin = "http://127.0.0.1:4180";
const fixture = "http://127.0.0.1:4181";
const fixtureEnv = {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
  AI_GATEWAY_API_KEY: "browser-test-fixture",
  AI_GATEWAY_MODEL: "test-hours-model",
  AI_GATEWAY_BASE_URL: fixture + "/v1",
};

function loopbackServer(name: string, address: string, availability: "available" | "unavailable", distDir: string) {
  const { port } = new URL(address);
  return {
    name,
    command: `node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port ${port}`,
    url: address + "/demo/parent/api/demo/profile",
    reuseExistingServer: false,
    env: {
      ...fixtureEnv,
      DESK_LOCAL_DEMO_PORT: port,
      DESK_LOCAL_DEMO_DIST_DIR: distDir,
      DESK_LOCAL_DEMO_SECRET: browserDemoSecret,
      DESK_DEMO_CLOCK: browserDemoClock,
      DESK_STAFF_AVAILABILITY: availability,
    },
  };
}

export default defineConfig({
  testDir: "tests/e2e",
  workers: 2,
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
      env: fixtureEnv,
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
    loopbackServer("Local demo", localDemoOrigin, "available", ".context/local-demo-test-next"),
    loopbackServer("Unavailable demo", unavailableDemoOrigin, "unavailable", ".context/unavailable-demo-4182"),
  ],
  use: { baseURL: localDemoOrigin },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
