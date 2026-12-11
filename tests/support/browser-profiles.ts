import { expect, type Page } from "@playwright/test";
import type pg from "pg";
import { resolveSession } from "../../src/adapters/demo-workspaces.ts";
import type { DemoProfile } from "../../src/contracts/demo-profile.ts";

export const localDemoOrigin = "http://127.0.0.1:4184";
export const unavailableDemoOrigin = "http://127.0.0.1:4182";
export const browserDemoClock = "2027-11-10T18:00:00Z";
export const browserDemoSecret = "browser-test-profile-fixture";

export async function signIn(page: Page, role: DemoProfile, origin = localDemoOrigin) {
  await page.goto(`${origin}/`);
  await page.getByRole("link", { name: role === "parent" ? "Parent · Maya Chen (Leo’s mom)" : "Staff · Nora", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeVisible();
}

export function profileApi(page: Page, path: string) {
  return new URL(`${new URL(page.url()).pathname}${path}`, page.url()).href;
}

export async function browserSession(pool: pg.Pool, page: Page, role: DemoProfile) {
  const cookies = await page.context().cookies(page.url());
  const token = cookies.find(cookie => cookie.name === `desk_session_${role}`)?.value;
  const session = token && await resolveSession(pool, token);
  if (!session || session.role !== role) throw new Error(`Missing synthetic ${role} session`);
  return session;
}
