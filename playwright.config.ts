import { defineConfig, devices } from "@playwright/test";

const origin = "http://127.0.0.1:4180";

export default defineConfig({
  testDir: "tests/e2e",
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 4180",
    url: origin + "/api/health",
    reuseExistingServer: false,
  },
  use: { baseURL: origin },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
