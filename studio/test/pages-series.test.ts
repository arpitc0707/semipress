import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createPage, listPages, readPage, savePage } from "../lib/pages.ts";
import { createSeries, listSeriesFiles, readSeriesFile, saveSeriesFile } from "../lib/series-file.ts";
import { splitPost } from "../lib/frontmatter-edit.ts";
import { StudioError } from "../lib/errors.ts";

const SITE = "site_title: T\nhero:\n  headline: H\nnav:\n  - label: About\n    href: /about\n";
const ABOUT = "---\n# keep me\ntitle: About\nslug: about\n---\n\nHi.\n";

async function contentDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-pages-"));
  await fs.writeFile(path.join(dir, "site.yml"), SITE);
  await fs.mkdir(path.join(dir, "pages"));
  await fs.writeFile(path.join(dir, "pages", "about.md"), ABOUT);
  await fs.mkdir(path.join(dir, "series"));
  await fs.writeFile(path.join(dir, "series", "basics.yml"), 'title: "The basics"   # working title\nslug: basics\n');
  await fs.mkdir(path.join(dir, "posts", "one"), { recursive: true });
  await fs.writeFile(path.join(dir, "posts", "one", "post.md"), "---\ntitle: One\nslug: one\nseries: basics\nseries_order: 1\n---\n");
  return dir;
}

const site = (dir: string) => fs.readFile(path.join(dir, "site.yml"), "utf8");
const refused = (status: number, pattern?: RegExp) => (e: StudioError) => e.status === status && (!pattern || pattern.test(e.message));

test("lists pages and saves only the changed frontmatter lines", async () => {
  const dir = await contentDir();
  assert.deepEqual(await listPages(dir), [{ name: "about", title: "About", slug: "about" }]);
  const { raw } = await readPage(dir, "about");
  await savePage(dir, "about", { baseRaw: raw, changes: { description: "Who I am" }, body: splitPost(raw).body + "More.\n" });
  assert.equal(
    await fs.readFile(path.join(dir, "pages", "about.md"), "utf8"),
    "---\n# keep me\ntitle: About\nslug: about\ndescription: Who I am\n---\n\nHi.\nMore.\n",
  );
});

test("won't save a page with a reserved or invalid slug", async () => {
  const dir = await contentDir();
  await assert.rejects(savePage(dir, "about", { baseRaw: ABOUT, changes: { slug: "feed" }, body: "" }), refused(422, /reserved/));
  await assert.rejects(savePage(dir, "about", { baseRaw: ABOUT, changes: { slug: "Not OK" }, body: "" }), refused(422, /slug/));
  assert.equal(await fs.readFile(path.join(dir, "pages", "about.md"), "utf8"), ABOUT);
  await assert.rejects(readPage(dir, "../site"), refused(400));
});

test("New page creates the file and adds the chosen link", async () => {
  const dir = await contentDir();
  assert.deepEqual(await createPage(dir, { title: "Now", slug: "now", link: "none" }), { name: "now" });
  assert.equal(await fs.readFile(path.join(dir, "pages", "now.md"), "utf8"), "---\ntitle: Now\nslug: now\n---\n\n");
  assert.equal(await site(dir), SITE);
  await createPage(dir, { title: "Uses", slug: "uses", link: "nav" });
  assert.match(await site(dir), /nav:\n  - label: About\n    href: \/about\n  - label: Uses\n    href: \/uses\n/);
  await createPage(dir, { title: "Terms", slug: "terms", link: "footer" });
  assert.match(await site(dir), /footer:\n  links:\n    - label: Terms\n      href: \/terms\n$/);
});

test("New page refuses reserved and taken slugs", async () => {
  const dir = await contentDir();
  await assert.rejects(createPage(dir, { title: "Feed", slug: "feed" }), refused(400, /reserved/));
  await assert.rejects(createPage(dir, { title: "About again", slug: "about" }), refused(409));
  await assert.rejects(createPage(dir, { title: "", slug: "x" }), refused(400));
  await assert.rejects(createPage(dir, { title: "X", slug: "x", link: "sidebar" as never }), refused(400));
});

test("lists series with their post counts and saves only changed lines", async () => {
  const dir = await contentDir();
  assert.deepEqual(await listSeriesFiles(dir), [{ name: "basics", slug: "basics", title: "The basics", posts: 1 }]);
  const { raw } = await readSeriesFile(dir, "basics");
  await saveSeriesFile(dir, "basics", { baseRaw: raw, changes: { title: "Basics", blurb: "Start here." } });
  assert.equal(
    await fs.readFile(path.join(dir, "series", "basics.yml"), "utf8"),
    'title: "Basics"   # working title\nslug: basics\nblurb: Start here.\n',
  );
});

test("a series slug can't change and the title can't be cleared", async () => {
  const dir = await contentDir();
  const { raw } = await readSeriesFile(dir, "basics");
  await assert.rejects(saveSeriesFile(dir, "basics", { baseRaw: raw, changes: { slug: "other" } }), refused(400));
  await assert.rejects(saveSeriesFile(dir, "basics", { baseRaw: raw, changes: { title: null } }), refused(422, /title/));
});

test("New series creates the file and refuses a taken slug", async () => {
  const dir = await contentDir();
  await createSeries(dir, { title: "Deep dives", slug: "deep-dives" });
  assert.equal(await fs.readFile(path.join(dir, "series", "deep-dives.yml"), "utf8"), "slug: deep-dives\ntitle: Deep dives\n");
  await assert.rejects(createSeries(dir, { title: "Basics", slug: "basics" }), refused(409));
  await assert.rejects(createSeries(dir, { title: "Bad", slug: "Bad Slug" }), refused(400));
});
