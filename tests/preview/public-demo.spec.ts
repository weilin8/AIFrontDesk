import { expect, test } from "@playwright/test";
import { signIn } from "../support/browser-profiles.ts";
import { exerciseProfileHandoff } from "../support/profile-handoff.ts";

test("the public picker opens a Parent chat and answers an office hours question", async ({ page, baseURL }) => {
  await signIn(page, "parent", baseURL);
  await page.getByLabel("Your question").fill("What are your weekday hours?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("log").getByText(/7:30 a\.m\. to 5:30 p\.m\./)).toBeVisible({ timeout: 15000 });
});

test("Parent and Staff share a handoff while another browser stays isolated", async ({ page, browser, baseURL }) => {
  if (!baseURL) throw new Error("Expected a Preview URL");
  await exerciseProfileHandoff(page, browser, baseURL);
});
