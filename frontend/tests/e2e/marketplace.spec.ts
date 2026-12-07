import { expect, test } from "@playwright/test";

const MOBILE_VIEWPORT = { width: 360, height: 800 };

test.describe("Enku Made mobile-first responsive & discovery E2E checks", () => {
  test("key public pages render at 360px width with zero horizontal overflow", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(MOBILE_VIEWPORT);

    for (const path of [
      "/",
      "/shop",
      "/artisans",
      "/leaderboard",
      "/how-rankings-work",
      "/policies/returns",
      "/cart",
      "/login",
    ]) {
      await page.goto(path);
      await expect(page.locator("h1").first()).toBeVisible();
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(hasOverflow, `Expected zero horizontal overflow on ${path}`).toBe(false);
    }
  });

  test("protected workspaces (/admin, /seller, /account) redirect guests to /login", async ({
    page,
  }) => {
    for (const protectedPath of ["/admin", "/seller", "/account"]) {
      await page.goto(protectedPath);
      await expect(page).toHaveURL(/\/login/);
    }
  });
});
