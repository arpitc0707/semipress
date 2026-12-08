import { test, expect } from "@playwright/test";
import { loadFixture, escapeRegExp, expectNotFoundOrForwarded, type Fixture } from "./helpers";

const RUN_DB_TESTS = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

test.skip(!RUN_DB_TESTS, "requires NEXT_PUBLIC_SUPABASE_URL and a published footer in site.yml");

let fx: Fixture;
test.beforeAll(async () => {
  fx = await loadFixture();
});

const pages: [string, () => string][] = [
  ["the homepage", () => "/"],
  ["a generic page", () => "/about"],
  ["a series page", () => `/series/${fx.seriesSlug}`],
  ["a post page", () => `/p/${fx.postSlug}`],
];

for (const [label, build] of pages) {
  test(`renders the site footer on ${label}`, async ({ page }) => {
    await page.goto(build());
    const footer = page.locator("body > footer");
    await expect(footer).toContainText(new RegExp(`©\\s*${new Date().getFullYear()}`));
    await expect(footer.locator("nav[aria-label='Footer'] a").first()).toBeVisible();
  });
}

test("footer links resolve without 404ing", async ({ page, request }) => {
  await page.goto("/");
  const hrefs = await page
    .locator("body > footer nav a")
    .evaluateAll((els) => els.map((el) => el.getAttribute("href")).filter((href): href is string => Boolean(href)));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of hrefs) {
    expect((await request.get(href)).status(), href).toBeLessThan(400);
  }
});

test("footer sits at the bottom of a short page", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  // The 404 page is the short page; with previous_site_url set, unknown
  // addresses leave the site instead, so there is nothing to measure here.
  test.skip((await expectNotFoundOrForwarded(request, "/does-not-exist")) === "forwarded", "unknown addresses go to the previous site");
  await page.goto("/does-not-exist");
  const footer = (await page.locator("body > footer").boundingBox())!;
  expect(footer.y + footer.height).toBeGreaterThanOrEqual(1400 - 2);
});
