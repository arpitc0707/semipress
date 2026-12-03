import { test, expect } from "@playwright/test";

const RUN_DB_TESTS = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

test.skip(!RUN_DB_TESTS, "requires NEXT_PUBLIC_SUPABASE_URL and the real About page");

test("renders the About page", async ({ page }) => {
  await page.goto("/about");
  await expect(page.locator("header img[src*='/site-assets/logo-']")).toBeVisible();
  await expect(page.locator("header nav a", { hasText: "Home" })).toBeVisible();
  await expect(page).toHaveTitle(/About \| semitechnicals/i);
  await expect(page.locator("h1")).toHaveText(/About/i);
});

test("404s for an unknown page slug", async ({ page }) => {
  const response = await page.goto("/does-not-exist");
  expect(response?.status()).toBe(404);
});

for (const [path, title] of [
  ["/privacy", "Privacy Policy"],
  ["/terms", "Terms of Service"],
] as const) {
  test(`renders the ${title} page and links to it from the footer`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(new RegExp(`${title} \\| semitechnicals`, "i"));
    await expect(page.locator("h1")).toHaveText(title);
    await expect(page.locator("body > footer").getByRole("link", { name: title })).toBeVisible();
  });
}
