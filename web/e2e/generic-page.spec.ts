import { test, expect } from "@playwright/test";
import { loadFixture, escapeRegExp, expectNotFoundOrForwarded, type Fixture } from "./helpers";

const RUN_DB_TESTS = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

test.skip(!RUN_DB_TESTS, "requires NEXT_PUBLIC_SUPABASE_URL and the real About page");

let fx: Fixture;
test.beforeAll(async () => {
  fx = await loadFixture();
});

test("renders the About page", async ({ page }) => {
  await page.goto("/about");
  await expect(page.locator("header img[src*='/site-assets/logo-']")).toBeVisible();
  await expect(page.locator("header nav a", { hasText: "Home" })).toBeVisible();
  await expect(page).toHaveTitle(escapeRegExp(`About | ${fx.siteTitle}`));
  await expect(page.locator("h1")).toHaveText(/About/i);
});

test("an unknown page slug 404s, or goes to the previous site", async ({ request }) => {
  await expectNotFoundOrForwarded(request, "/does-not-exist");
});

for (const [path, title] of [
  ["/privacy", "Privacy Policy"],
  ["/terms", "Terms of Service"],
] as const) {
  test(`renders the ${title} page and links to it from the footer`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(escapeRegExp(`${title} | ${fx.siteTitle}`));
    await expect(page.locator("h1")).toHaveText(title);
    await expect(page.locator("body > footer").getByRole("link", { name: title })).toBeVisible();
  });
}
