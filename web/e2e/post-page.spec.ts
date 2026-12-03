import { test, expect } from "@playwright/test";
import { loadFixture, escapeRegExp, type Fixture } from "./helpers";

const RUN_DB_TESTS = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

test.skip(!RUN_DB_TESTS, "requires NEXT_PUBLIC_SUPABASE_URL and a published post in a series");

let fx: Fixture;
test.beforeAll(async () => {
  fx = await loadFixture();
});

test("renders a published post with header, TOC, body, and nav", async ({ page }) => {
  await page.goto(`/p/${fx.postSlug}`);

  await expect(page).toHaveTitle(escapeRegExp(fx.postTitle));
  await expect(page.locator("h1")).toHaveText(escapeRegExp(fx.postTitle));
  await expect(page.locator("text=min read")).toBeVisible();

  const toc = page.locator('nav[aria-label="Table of contents"]');
  const hasToc = await toc.isVisible().catch(() => false);
  if (hasToc) {
    await expect(toc.locator("a").first()).toBeVisible();
  }

  await expect(page.locator("figure.diagram img").first()).toBeVisible();
});

test("footer uses the native subscribe form, not the Substack iframe", async ({ page }) => {
  await page.goto(`/p/${fx.postSlug}`);
  const form = page.locator("footer form[method='get'][action^='https://']");
  await expect(form).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("on a wide screen, Contents sits at the left edge, in line with the navbar", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto(`/p/${fx.postSlug}`);
  const toc = page.locator('nav[aria-label="Table of contents"]');
  await expect(toc).toBeVisible();
  const box = await toc.boundingBox();
  expect(box!.x).toBeLessThan(40);
});

test("Share copies the post URL with utm params", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`/p/${fx.postSlug}`);
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("button", { name: "Copied!" })).toBeVisible();

  const url = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  expect(url.pathname).toBe(`/p/${fx.postSlug}`);
  expect(url.searchParams.get("utm_source")).toBe("share");
  expect(url.searchParams.get("utm_medium")).toBe("copy_link");
  expect(url.searchParams.get("utm_campaign")).toBe(fx.postSlug);
});

test("Share is centered below the last paragraph and above the footer divider", async ({ page }) => {
  await page.goto(`/p/${fx.postSlug}`);
  const share = (await page.getByRole("button", { name: "Share" }).boundingBox())!;
  const footer = (await page.locator("article > footer").boundingBox())!;
  const article = (await page.locator("article").boundingBox())!;
  const lastParagraph = (await page.locator("article p").last().boundingBox())!;

  expect(lastParagraph.y + lastParagraph.height).toBeLessThanOrEqual(share.y);
  expect(share.y + share.height).toBeLessThan(footer.y);
  expect(Math.abs(share.x + share.width / 2 - (article.x + article.width / 2))).toBeLessThan(2);
});

test("the subscribe form has no container box or heading text", async ({ page }) => {
  await page.goto(`/p/${fx.postSlug}`);
  await expect(page.getByText("Subscribe to get")).toHaveCount(0);
  await expect(page.locator("footer form")).toBeVisible();
});
