import { test, expect } from "@playwright/test";
import { loadFixture, escapeRegExp, type Fixture } from "./helpers";

const RUN_DB_TESTS = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

test.skip(!RUN_DB_TESTS, "requires NEXT_PUBLIC_SUPABASE_URL and real published content");

let fx: Fixture;
test.beforeAll(async () => {
  fx = await loadFixture();
});

test("renders the navbar, hero headline, and recent posts", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("header img[src*='/site-assets/logo-']")).toBeVisible();
  await expect(page.locator("header nav a", { hasText: "Home" })).toBeVisible();
  await expect(page.locator("header nav a", { hasText: "About" })).toBeVisible();
  await expect(page.locator("h1").first()).toBeVisible();
  await expect(page.locator(`a[href='/p/${fx.postSlug}']`)).toBeVisible();
});

test("nav links resolve without 404ing", async ({ page }) => {
  await page.goto("/");
  const hrefs = await page
    .locator("header nav a")
    .evaluateAll((els) => els.map((el) => el.getAttribute("href")).filter((href): href is string => Boolean(href)));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of hrefs) {
    const response = await page.goto(href);
    expect(response?.status()).toBeLessThan(400);
  }
});

test("renders the subscribe form", async ({ page }) => {
  await page.goto("/");
  const form = page.locator("form[method='get'][action^='https://']");
  await expect(form).toBeVisible();
  await expect(form.locator("input[type='email'][name='email']")).toBeVisible();
});

test("marks the current page's nav link as active", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("header nav a[aria-current='page']")).toHaveText("Home");
  await page.goto("/about");
  await expect(page.locator("header nav a[aria-current='page']")).toHaveText("About");
});

test("navbar icon, wordmark, and favicon assets all load", async ({ page, request }) => {
  await page.goto("/");
  for (const selector of ["header img[src*='/site-assets/icon-']", "header img[src*='/site-assets/logo-']"]) {
    const src = await page.locator(selector).first().getAttribute("src");
    expect(src, selector).toBeTruthy();
    expect((await request.get(src!)).status(), src!).toBe(200);
  }
  const favicon = await page.locator("link[rel=icon]").first().getAttribute("href");
  expect((await request.get(favicon!)).status()).toBe(200);
});

for (const width of [320, 375]) {
  test(`homepage does not scroll sideways at ${width}px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
