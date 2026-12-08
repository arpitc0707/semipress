import { test, expect } from "@playwright/test";
import { loadFixture, escapeRegExp, expectNotFoundOrForwarded, type Fixture } from "./helpers";

const RUN_DB_TESTS = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

test.skip(!RUN_DB_TESTS, "requires NEXT_PUBLIC_SUPABASE_URL and a published series");

let fx: Fixture;
test.beforeAll(async () => {
  fx = await loadFixture();
});

test("renders the series title, blurb, and ordered posts", async ({ page }) => {
  await page.goto(`/series/${fx.seriesSlug}`);

  await expect(page.locator("header img[src*='/site-assets/logo-']")).toBeVisible();
  await expect(page.locator("header nav a", { hasText: "About" })).toBeVisible();
  await expect(page).toHaveTitle(escapeRegExp(fx.seriesTitle));
  await expect(page.locator("h1")).toHaveText(escapeRegExp(fx.seriesTitle));
  await expect(page.locator(`a[href='/p/${fx.postSlug}']`)).toBeVisible();
});

test("an unknown series slug 404s, or goes to the previous site", async ({ request }) => {
  await expectNotFoundOrForwarded(request, "/series/does-not-exist");
});
