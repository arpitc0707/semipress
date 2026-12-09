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

test("shows a live word count", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/second-post");
  await expect(page.getByText("0 words")).toBeVisible();
  await page.getByRole("tab", { name: "Write" }).click();
  await page.getByLabel("Post body (Markdown)").fill("One [linked](https://example.com) word.");
  await expect(page.getByText("3 words")).toBeVisible();
  await page.getByLabel("Post body (Markdown)").fill("");
  await expect(page.getByText("0 words")).toBeVisible();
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
  await expect(img).toHaveAttribute("src", /\/api\/diagram\?src=/);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);

  // Typing updates the preview in place: no frame reload, scroll position kept.
  let frameLoads = 0;
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) frameLoads++;
  });
  await page.setViewportSize({ width: 1280, height: 400 });
  await preview.locator("body").evaluate(() => window.scrollTo(0, 200));
  const scrolled = await preview.locator("body").evaluate(() => window.scrollY);
  await bodyBox.press("End");
  await bodyBox.pressSequentially("More text.");
  await expect(preview.locator("body")).toContainText("More text.");
  expect(frameLoads).toBe(0);
  expect(await preview.locator("body").evaluate(() => window.scrollY)).toBe(scrolled);

  // Post HTML never runs scripts, even inline handlers.
  await bodyBox.fill(`${await bodyBox.inputValue()}\n\n<img src="nope" onerror="document.title='pwned'">\n`);
  await expect(preview.locator('img[src="nope"]')).toHaveCount(1);
  expect(await preview.locator("body").evaluate(() => document.title)).not.toBe("pwned");
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByLabel("Subtitle").fill("A subtitle");
  await expect(page.getByText("● Unsaved")).toBeVisible();
  // ⌘S (Ctrl+S elsewhere) saves, like the Save button.
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByText("● Unsaved")).toBeHidden();
  const raw = await fs.readFile(POST, "utf8");
  expect(raw).toContain("subtitle: A subtitle");
  expect(raw).toContain("# Comments in frontmatter must survive saves.");
  expect(raw).toContain("topics: [testing, fixtures]");
  expect(raw).toContain("- What is a fixture?");
  expect(raw).toContain("Added line.");
});

test("resizes the editor/preview split and remembers it", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/hello-world");
  const divider = page.getByRole("separator", { name: "Resize editor and preview" });
  await expect(divider).toHaveAttribute("aria-valuenow", "50");

  const box = (await divider.boundingBox())!;
  const width = page.viewportSize()!.width;
  await page.mouse.move(box.x + box.width / 2, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(width * 0.35, box.y + 100, { steps: 5 });
  await page.mouse.up();
  const dragged = Number(await divider.getAttribute("aria-valuenow"));
  expect(dragged).toBeGreaterThan(30);
  expect(dragged).toBeLessThan(40);

  await divider.focus();
  await page.keyboard.press("End");
  await expect(divider).toHaveAttribute("aria-valuenow", "75");
  await page.reload();
  await expect(page.getByRole("separator", { name: "Resize editor and preview" })).toHaveAttribute("aria-valuenow", "75");

  await page.getByRole("separator", { name: "Resize editor and preview" }).dblclick();
  await expect(page.getByRole("separator", { name: "Resize editor and preview" })).toHaveAttribute("aria-valuenow", "50");
});

test("warns when the file changes outside the Studio", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/hello-world");
  await expect(page.getByLabel("Post body (Markdown)")).toBeVisible();
  await fs.appendFile(POST, "\nExternal edit.\n");
  // The Studio checks every 5 s; the first check after a code change also
  // waits for the dev server to compile the route, so allow three rounds.
  await expect(page.getByText("This file changed outside the Studio")).toBeVisible({ timeout: 15_000 });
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

test("setting Status to Published fills an empty FAQ and keeps the written questions", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/hello-world");
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByLabel("Status").selectOption("published");
  await expect(page.getByText("Filled in from the post because you set Status to Published")).toBeVisible();
  // The FAQ was empty, so it's filled; the questions already written stay.
  await expect(page.locator("#field-faq")).toHaveValue(/Is this fake\?/);
  await expect(page.locator("#field-answers input").first()).toHaveValue("What is a fixture?");
  await expect(page.getByText("● Unsaved")).toBeVisible();
});

test("publishes after a dry run and commits the published files", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Update site", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Update site" });
  await expect(dialog).toContainText("hello-world");
  await dialog.getByRole("button", { name: /^Update \d+ items?$/ }).click();
  await expect(dialog).toContainText("Site updated");
  await expect(dialog).toContainText("Committed");
  const subject = execFileSync("git", ["log", "-1", "--format=%s"], { cwd: CONTENT_DIR }).toString().trim();
  expect(subject).toMatch(/^Publish: /);
});

test("deletes a draft and commits the deletion", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/second-post");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Delete post" });
  await expect(dialog).toContainText("posts/second-post/");
  await dialog.getByRole("button", { name: "Delete post" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Second post" })).toHaveCount(0);
  await expect(fs.access(path.join(CONTENT_DIR, "posts", "second-post"))).rejects.toThrow();
  const subject = execFileSync("git", ["log", "-1", "--format=%s"], { cwd: CONTENT_DIR }).toString().trim();
  expect(subject).toBe("Delete post: second-post");
});

test("renames a published post's folder on save, redirects its old slug, and removes it once deleted", async ({ page }) => {
  const dir = path.join(CONTENT_DIR, "posts", "live-one");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "post.md"), "---\ntitle: Live one\nslug: live-one\nstatus: published\n---\n\nLive.\n");
  await signIn(page);

  // Update the site, so it's on the (fake) site.
  await page.getByRole("button", { name: "Update site", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "Update site" });
  await dialog.getByRole("button", { name: /^Update \d+ items?/ }).click();
  await expect(dialog).toContainText("Site updated");
  await dialog.getByRole("button", { name: "Close" }).click();

  // A new slug: the editor says what saving will do, then renames the folder.
  await page.goto("/posts/live-one");
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByLabel("URL slug").fill("still-live");
  await expect(page.getByText("Saving renames this post's folder to posts/still-live/.")).toBeVisible();
  await expect(page.getByText("/p/live-one redirects to /p/still-live")).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/posts\/still-live$/);
  await expect(fs.access(path.join(CONTENT_DIR, "posts", "still-live", "post.md"))).resolves.toBeUndefined();
  await expect(fs.access(dir)).rejects.toThrow();
  const subject = execFileSync("git", ["log", "-1", "--format=%s"], { cwd: CONTENT_DIR }).toString().trim();
  expect(subject).toBe("Rename post: live-one → still-live");

  // The publish preview shows the rename and the redirect.
  await page.getByRole("button", { name: "Update site", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Update site" });
  await expect(dialog).toContainText("Renamed from live-one; /p/live-one will redirect to /p/still-live");
  await dialog.getByRole("button", { name: /^Update \d+ items?/ }).click();
  await expect(dialog).toContainText("Site updated");
  await dialog.getByRole("button", { name: "Close" }).click();

  // A published post can be deleted; the next publish removes it from the site.
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Delete post" });
  await expect(dialog).toContainText("It stays on the site until you next choose Update site");
  await dialog.getByRole("button", { name: "Delete post" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("button", { name: "Update site", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Update site" });
  await expect(dialog).toContainText("Will be removed from the site");
  await expect(dialog).toContainText("still-live");
  await dialog.getByRole("button", { name: /remove 1 post/i }).click();
  await expect(dialog).toContainText("Removed from the site");
});

test("edits the theme: live sample, contrast warning, save, and the post preview", async ({ page }) => {
  const SITE = path.join(CONTENT_DIR, "site.yml");
  const before = await fs.readFile(SITE, "utf8");
  await signIn(page);
  await page.getByRole("link", { name: "Site" }).click();
  await expect(page).toHaveURL(/\/site$/);
  await expect(page.getByRole("heading", { name: "Theme" })).toBeVisible();

  const sample = page.frameLocator('iframe[title="Theme sample"]');
  await page.getByLabel("Accent colour", { exact: true }).fill("#aa0000");
  await expect.poll(() => sample.locator("a").evaluate((el) => getComputedStyle(el).color)).toBe("rgb(170, 0, 0)");

  await page.getByLabel("Body font", { exact: true }).fill("Studio Test Sans");
  await page.getByRole("group", { name: "Body font files" }).getByRole("checkbox", { name: /assets\/fonts\/inter\.woff2/ }).check();
  await expect(page.getByText("weights 100–900, normal").first()).toBeVisible();
  await expect
    .poll(() =>
      sample.locator("body").evaluate(async () => {
        await document.fonts.ready;
        return document.fonts.check('16px "Studio Test Sans"') && getComputedStyle(document.querySelector(".prose p")!).fontFamily;
      }),
    )
    .toMatch(/^"Studio Test Sans"/);

  await page.getByLabel("Text colour", { exact: true }).fill("#dddddd");
  await expect(page.getByText(/contrast ratio of [\d.]+:1/)).toBeVisible();
  await page.getByLabel("Text colour", { exact: true }).fill("");
  await expect(page.getByText(/contrast ratio of/)).toBeHidden();

  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("● Unsaved")).toBeHidden();
  const after = await fs.readFile(SITE, "utf8");
  expect(after.startsWith(before.replace(/\n*$/, "\n"))).toBe(true);
  expect(after).toContain('accent: "#aa0000"');
  expect(after).toContain("name: Studio Test Sans");

  // The post preview uses the saved theme.
  await page.goto("/posts/hello-world");
  const preview = page.frameLocator('iframe[title="Preview"]');
  await expect
    .poll(() => preview.locator("body").evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim()))
    .toBe("#aa0000");
});

test("creates a page with a footer link, writes it and previews it", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Pages", exact: true }).click();
  await page.getByRole("button", { name: "New page" }).click();
  const dialog = page.getByRole("dialog", { name: "New page" });
  await dialog.getByLabel("Title").fill("Now");
  await expect(dialog.getByLabel("Slug")).toHaveValue("now");
  await expect(dialog.getByLabel("Footer")).toBeChecked();
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/\/pages\/now$/);
  expect(await fs.readFile(path.join(CONTENT_DIR, "site.yml"), "utf8")).toMatch(/footer:\n  links:\n    - label: Now\n      href: \/now\n/);

  await page.getByLabel("Page body (Markdown)").fill("What I'm doing now.\n");
  await expect(page.frameLocator('iframe[title="Preview"]').locator("body")).toContainText("What I'm doing now.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("● Unsaved")).toBeHidden();
  expect(await fs.readFile(path.join(CONTENT_DIR, "pages", "now.md"), "utf8")).toBe("---\ntitle: Now\nslug: now\n---\nWhat I'm doing now.\n");
});

test("creates a series and edits its blurb", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Series", exact: true }).click();
  await expect(page.getByRole("link", { name: "Demo Series" })).toBeVisible();
  await page.getByRole("button", { name: "New series" }).click();
  const dialog = page.getByRole("dialog", { name: "New series" });
  await dialog.getByLabel("Title").fill("Deep dives");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/\/series\/deep-dives$/);
  await page.getByLabel("Blurb").fill("Long reads.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("● Unsaved")).toBeHidden();
  expect(await fs.readFile(path.join(CONTENT_DIR, "series", "deep-dives.yml"), "utf8")).toBe("slug: deep-dives\ntitle: Deep dives\nblurb: Long reads.\n");
});

test("edits site settings: reorders nav links and picks a logo", async ({ page }) => {
  const SITE = path.join(CONTENT_DIR, "site.yml");
  await fs.writeFile(SITE, (await fs.readFile(SITE, "utf8")).replace("nav:\n", "nav:\n  - label: Now\n    href: /now\n"));
  await signIn(page);
  await page.goto("/site");
  await expect(page.getByLabel("Nav link 1 label")).toHaveValue("Now");
  await page.getByRole("button", { name: "Move nav link 1 down" }).click();
  await expect(page.getByLabel("Nav link 1 label")).toHaveValue("About");
  // The live preview shows each field where it appears, highlighted while you edit it.
  const sitePreview = page.frameLocator('iframe[title="Site preview"]');
  await page.getByLabel("Headline").fill("A new headline");
  const previewHeadline = sitePreview.locator('[data-field="hero.headline"]');
  await expect(previewHeadline).toHaveText("A new headline");
  await expect.poll(() => previewHeadline.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
  await page.getByLabel("Search description").focus();
  await expect(page.getByText(/Not shown on the page: search engines/)).toBeVisible();
  // The fixture still uses the old `bio` key: it shows as the creator bio.
  await expect(page.getByLabel("Creator bio")).toHaveValue("A fixture publication.");
  await page.getByLabel("Creator bio").fill("Written by [Test](https://example.com).");
  await expect(sitePreview.locator('[data-field="creator_bio"] a')).toHaveText("Test");
  await page.getByLabel("Logo").selectOption("assets/logo.png");
  await expect.poll(() => page.locator('img[src*="logo.png"]').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("● Unsaved")).toBeHidden();
  const saved = await fs.readFile(SITE, "utf8");
  expect(saved).toContain("nav:\n  - label: About\n    href: /about\n  - label: Now\n    href: /now\n");
  expect(saved).toContain("images:\n  logo: assets/logo.png\n");
  expect(saved).toContain("site_title: Test Publication\n");
  expect(saved).toContain("headline: A new headline\n");
  expect(saved).toContain("creator_bio: Written by [Test](https://example.com).\n");
  expect(saved).not.toMatch(/^bio:/m);
});

test("copies a post for the newsletter, as a teaser or the full post", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page);

  // Without a site address the body can't be copied.
  await page.goto("/posts/hello-world");
  await page.getByRole("button", { name: "Copy for newsletter" }).click();
  let dialog = page.getByRole("dialog", { name: "Copy for newsletter" });
  await expect(dialog).toContainText("Add your site's address");
  await expect(dialog.getByRole("button", { name: "Copy body" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  await page.goto("/site");
  await page.getByLabel("Site address", { exact: true }).fill("https://fixture.example");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("● Unsaved")).toBeHidden();

  await page.goto("/posts/hello-world");
  await page.getByRole("button", { name: "Copy for newsletter" }).click();
  dialog = page.getByRole("dialog", { name: "Copy for newsletter" });
  await expect(dialog.getByRole("radio", { name: "Full post" })).toHaveAttribute("aria-checked", "true");
  const preview = page.frameLocator('iframe[title="Email preview"]');
  // The teaser is a blurb for another issue: no title or subtitle to copy.
  await dialog.getByRole("radio", { name: "Teaser" }).click();
  await expect(preview.getByRole("link", { name: "Read the full post →" })).toHaveAttribute("href", "https://fixture.example/p/hello-world");
  await expect(dialog.getByRole("button", { name: "Copy title" })).toHaveCount(0);
  await expect(dialog).toContainText("aren't online yet");

  // Full post is the default, with the title to copy separately.
  await dialog.getByRole("radio", { name: "Full post" }).click();
  await expect(dialog.getByRole("button", { name: "Copy title" })).toBeVisible();
  await expect(preview.getByRole("link", { name: "Read this on Test Publication" })).toBeVisible();
  await expect(preview.locator("img")).toHaveAttribute("src", "http://127.0.0.1:9/storage/v1/object/public/diagrams/demo/box.svg.png");

  await dialog.getByRole("button", { name: "Copy body" }).click();
  await expect(dialog.getByRole("button", { name: "Copied" })).toBeVisible();
  const clipboard = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return { html: await (await item.getType("text/html")).text(), text: await (await item.getType("text/plain")).text() };
  });
  expect(clipboard.html).toContain('<a href="https://fixture.example/p/hello-world">Read this on Test Publication</a>');
  expect(clipboard.html).not.toMatch(/class=|<div/);
  expect(clipboard.html).toContain('<figure style="text-align:center"><img src="http://127.0.0.1:9/storage/v1/object/public/diagrams/demo/box.svg.png"');
  expect(clipboard.text).toContain("Read this on Test Publication");
});

test("makes a diagram from a selection, refines it to v2, saves it and refines the saved file", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/hello-world");
  await page.getByRole("tab", { name: "Write" }).click();
  const bodyBox = page.getByLabel("Post body (Markdown)");
  const makeButton = page.getByRole("button", { name: "Make diagram" });
  await expect(makeButton).toBeDisabled();

  // Select the first paragraph that isn't a directive.
  await bodyBox.evaluate((el: HTMLTextAreaElement) => {
    const start = el.value.indexOf("Intro");
    el.focus();
    el.setSelectionRange(start, start);
  });
  for (let i = 0; i < 5; i++) await bodyBox.press("Shift+ArrowRight");
  await makeButton.click();
  const dialog = page.getByRole("dialog", { name: "Make diagram" });
  await expect(dialog).toContainText("Selected text");
  await dialog.getByRole("button", { name: "Generate" }).click();
  const frame = page.frameLocator('iframe[title="Diagram preview"]');
  await expect(frame.locator("body")).toContainText("First draft");
  await expect(dialog.getByLabel("File name")).toHaveValue("fake_diagram");

  await dialog.getByLabel("What to change").fill("bigger labels");
  await dialog.getByRole("button", { name: "Make this change" }).click();
  await expect(frame.locator("body")).toContainText("Revised: bigger labels");
  await dialog.getByRole("tab", { name: "v1" }).click();
  await expect(frame.locator("body")).toContainText("First draft");
  await dialog.getByRole("tab", { name: "v2" }).click();

  await dialog.getByLabel("Folder").fill("demo");
  await dialog.getByRole("button", { name: "Save diagram" }).click();
  await expect(dialog).toBeHidden();
  await expect(bodyBox).toHaveValue(/::diagram\{src="diagrams\/demo\/fake_diagram\.html" alt="A fake diagram" caption="A fake caption"\}/);
  const saved = await fs.readFile(path.join(CONTENT_DIR, "diagrams", "demo", "fake_diagram.html"), "utf8");
  expect(saved).toContain("Revised: bigger labels");

  // The cursor on that line offers Refine diagram, starting from the saved file.
  await bodyBox.evaluate((el: HTMLTextAreaElement) => {
    const at = el.value.indexOf("::diagram{src=\"diagrams/demo/fake_diagram");
    el.focus();
    el.setSelectionRange(at + 3, at + 3);
  });
  await bodyBox.press("ArrowRight");
  await page.getByRole("button", { name: "Refine diagram" }).click();
  const refine = page.getByRole("dialog", { name: "Refine diagram" });
  await expect(page.frameLocator('iframe[title="Diagram preview"]').locator("body")).toContainText("Revised: bigger labels");
  await expect(refine.getByRole("button", { name: "Save this version" })).toBeDisabled();

  // Saving a refined version updates the post preview's image, even though
  // the file name, alt text and caption are unchanged.
  const preview = page.frameLocator('iframe[title="Preview"]');
  const img = preview.locator('img[src*="fake_diagram"]');
  await expect(img).toHaveAttribute("src", /&v=\d+/);
  const before = await img.getAttribute("src");
  await refine.getByLabel("What to change").fill("again");
  await refine.getByRole("button", { name: "Make this change" }).click();
  await expect(page.frameLocator('iframe[title="Diagram preview"]').locator("body")).toContainText("Revised: again");
  await refine.getByRole("button", { name: "Save this version" }).click();
  await expect(refine).toBeHidden();
  await expect.poll(() => img.getAttribute("src")).not.toBe(before);
  expect(await fs.readFile(path.join(CONTENT_DIR, "diagrams", "demo", "fake_diagram.html"), "utf8")).toContain("Revised: again");
});

test("creates a series from the post editor, renames it with its posts, and renames then deletes a page", async ({ page }) => {
  await signIn(page);
  // New series… in the post's Series field.
  await page.goto("/posts/hello-world");
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByLabel("Series", { exact: true }).selectOption({ label: "New series…" });
  await page.getByLabel("New series title").fill("Field notes");
  await expect(page.getByLabel("New series slug")).toHaveValue("field-notes");
  await page.getByRole("button", { name: "Create series" }).click();
  await expect(page.getByLabel("Series", { exact: true })).toHaveValue("field-notes");
  await page.getByLabel("Part number").fill("1");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("● Unsaved")).toBeHidden();
  expect(await fs.readFile(POST, "utf8")).toContain("series: field-notes");

  // Renaming the series renames its file and moves the post, in one commit.
  await page.goto("/series/field-notes");
  await page.getByLabel("URL slug").fill("notes");
  await expect(page.getByText("and changes the series of this post: hello-world")).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/series\/notes$/);
  expect(await fs.readFile(path.join(CONTENT_DIR, "series", "notes.yml"), "utf8")).toContain("previous_slugs:");
  expect(await fs.readFile(POST, "utf8")).toContain("series: notes");
  let subject = execFileSync("git", ["log", "-1", "--format=%s"], { cwd: CONTENT_DIR }).toString().trim();
  expect(subject).toBe("Rename series: field-notes → notes");
  await expect(page.getByText("To delete this series, first move its posts")).toBeVisible();

  // Renaming a page renames its file; Delete removes it.
  await page.goto("/pages/now");
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByLabel("URL slug").fill("now-page");
  await expect(page.getByText("Saving renames this page's file to pages/now-page.md")).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/pages\/now-page$/);
  subject = execFileSync("git", ["log", "-1", "--format=%s"], { cwd: CONTENT_DIR }).toString().trim();
  expect(subject).toBe("Rename page: now → now-page");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Delete page" });
  await expect(dialog).toContainText("pages/now-page.md");
  await dialog.getByRole("button", { name: "Delete page" }).click();
  await expect(page).toHaveURL(/\/pages$/);
  await expect(fs.access(path.join(CONTENT_DIR, "pages", "now-page.md"))).rejects.toThrow();
});
