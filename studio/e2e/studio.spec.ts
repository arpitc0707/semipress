import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { CONTENT_DIR, TOKEN } from "./paths.mjs";

test.describe.configure({ mode: "serial" });

const POST = path.join(CONTENT_DIR, "posts", "hello-world", "post.md");
const signIn = (page: Page) => page.goto(`/?token=${TOKEN}`);

test("refuses requests without the Studio token", async ({ request }) => {
  const response = await request.get("/", { maxRedirects: 0 });
  expect(response.status()).toBe(403);
});

test("refuses a write from another site even with the token", async ({ request }) => {
  const response = await request.post("/api/posts", {
    headers: { cookie: `semipress_studio=${TOKEN}`, origin: "http://evil.example" },
    data: { title: "Sneaky" },
  });
  expect(response.status()).toBe(403);
  await expect(fs.access(path.join(CONTENT_DIR, "posts", "sneaky"))).rejects.toThrow();
});

test("lists posts", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("link", { name: "Hello, world" })).toBeVisible();
});

test("creates a post", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "New post" }).click();
  await page.getByLabel("Title").fill("Second post");
  await expect(page.getByLabel("Slug")).toHaveValue("second-post");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/\/posts\/second-post$/);
  const raw = await fs.readFile(path.join(CONTENT_DIR, "posts", "second-post", "post.md"), "utf8");
  expect(raw).toContain("status: draft");
});

test("edits, previews and saves without touching other lines", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/hello-world");
  const bodyBox = page.getByLabel("Post body (Markdown)");
  await bodyBox.fill(`${await bodyBox.inputValue()}\nAdded line.\n`);
  const preview = page.frameLocator('iframe[title="Preview"]');
  await expect(preview.locator("body")).toContainText("Added line.");
  // The site CSS was copied into the frame.
  await expect.poll(() => preview.locator("h1").first().evaluate((el) => getComputedStyle(el).fontSize)).toBe("36px");
  const img = preview.locator("img");
  // The sandboxed frame can't send the Studio's cookie, so diagrams arrive as data: URLs.
  await expect(img).toHaveAttribute("src", /^data:image\/png/);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByLabel("Subtitle").fill("A subtitle");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("● Unsaved")).toBeHidden();
  const raw = await fs.readFile(POST, "utf8");
  expect(raw).toContain("subtitle: A subtitle");
  expect(raw).toContain("# Comments in frontmatter must survive saves.");
  expect(raw).toContain("topics: [testing, fixtures]");
  expect(raw).toContain("- What is a fixture?");
  expect(raw).toContain("Added line.");
});

test("warns when the file changes outside the Studio", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/hello-world");
  await expect(page.getByLabel("Post body (Markdown)")).toBeVisible();
  await fs.appendFile(POST, "\nExternal edit.\n");
  await expect(page.getByText("This file changed outside the Studio")).toBeVisible({ timeout: 10_000 });
});

test("suggests metadata; Use all fills fields and Undo restores them", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/hello-world");
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByRole("button", { name: "Suggest metadata" }).click();
  await expect(page.getByText("A fake description.")).toBeVisible();
  await page.getByRole("button", { name: "Use all" }).click();
  await expect(page.getByLabel("Search description")).toHaveValue("A fake description.");
  await expect(page.getByText("● Unsaved")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByLabel("Search description")).toHaveValue("");
  // Every field, including the topics and answers Use all overwrote, is back
  // to what's on disk, so nothing is left unsaved.
  await expect(page.getByText("● Unsaved")).toBeHidden();
});

test("publishes after a dry run and commits the published files", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Publish" });
  await expect(dialog).toContainText("hello-world");
  await dialog.getByRole("button", { name: /^Publish \d+ items?$/ }).click();
  await expect(dialog).toContainText("Published");
  await expect(dialog).toContainText("Committed");
  const subject = execFileSync("git", ["log", "-1", "--format=%s"], { cwd: CONTENT_DIR }).toString().trim();
  expect(subject).toMatch(/^Publish: /);
});
