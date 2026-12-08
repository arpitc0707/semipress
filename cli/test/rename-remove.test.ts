// cli/test/rename-remove.test.ts
// Renaming and removing posts. DB-gated like the other sync tests: run them
// only against a throwaway database, never a live publication's.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { syncPost } from "../src/sync/sync-post.ts";
import { syncPage } from "../src/sync/sync-page.ts";
import { syncSeries } from "../src/sync/sync-series.ts";
import { publishContent } from "../src/publish.ts";
import { getSql } from "../src/db.ts";
import { ValidationError } from "../src/errors.ts";

const RUN_DB_TESTS = Boolean(process.env.SUPABASE_DB_URL);
const opts = { skip: !RUN_DB_TESTS };

after(async () => {
  if (RUN_DB_TESTS) await getSql().end();
});

const unique = () => `rr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

async function contentDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "semi-rename-"));
}

async function writePost(dir: string, folder: string, fm: string): Promise<string> {
  const file = path.join(dir, "posts", folder, "post.md");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `---\ntitle: T\n${fm}\n---\n\nBody.\n`);
  return file;
}

const row = async (slug: string) => (await getSql()`select id, slug, source_path from post where slug = ${slug}`)[0];
const redirect = async (old: string) => (await getSql()`select post_id from redirect where old_path = ${"/p/" + old}`)[0];
const cleanup = async (...slugs: string[]) => {
  await getSql()`delete from post where slug = any(${slugs})`;
};

test("a slug change in the same file keeps the row and redirects the published old slug", opts, async () => {
  const dir = await contentDir();
  const [a, b] = [unique(), unique()];
  const file = await writePost(dir, a, `slug: ${a}\nstatus: published`);
  const first = await syncPost(file, dir);
  await fs.writeFile(file, (await fs.readFile(file, "utf8")).replace(`slug: ${a}`, `slug: ${b}`));
  const second = await syncPost(file, dir);
  assert.equal(second.previousSlug, a);
  assert.equal(second.id, first.id);
  assert.equal((await row(b)).id, first.id);
  assert.equal((await redirect(a)).post_id, first.id);
  await cleanup(b);
  assert.equal(await redirect(a), undefined, "deleting the post deletes its redirects");
});

test("a moved folder keeps the row; previous_slugs links a slug and folder change", opts, async () => {
  const dir = await contentDir();
  const [a, b] = [unique(), unique()];
  const first = await syncPost(await writePost(dir, a, `slug: ${a}\nstatus: published`), dir);
  await fs.rm(path.join(dir, "posts", a), { recursive: true });
  const moved = await syncPost(await writePost(dir, b, `slug: ${b}\nstatus: published\nprevious_slugs: [${a}]`), dir);
  assert.equal(moved.id, first.id);
  assert.equal((await row(b)).source_path, path.join("posts", b, "post.md"));
  assert.equal((await redirect(a)).post_id, first.id);
  await cleanup(b);
});

test("a new post taking an old slug removes that redirect", opts, async () => {
  const dir = await contentDir();
  const [a, b] = [unique(), unique()];
  const file = await writePost(dir, a, `slug: ${a}\nstatus: published`);
  await syncPost(file, dir);
  await fs.writeFile(file, (await fs.readFile(file, "utf8")).replace(`slug: ${a}`, `slug: ${b}`));
  await syncPost(file, dir);
  assert.ok(await redirect(a));
  await syncPost(await writePost(dir, `${a}-new`, `slug: ${a}\nstatus: published`), dir);
  assert.equal(await redirect(a), undefined);
  await cleanup(a, b);
});

test("a slug used by another post is an error", opts, async () => {
  const dir = await contentDir();
  const [a, b] = [unique(), unique()];
  const fileA = await writePost(dir, a, `slug: ${a}`);
  await syncPost(fileA, dir);
  await syncPost(await writePost(dir, b, `slug: ${b}`), dir);
  await fs.writeFile(fileA, (await fs.readFile(fileA, "utf8")).replace(`slug: ${a}`, `slug: ${b}`));
  await assert.rejects(syncPost(fileA, dir), (e: Error) => e instanceof ValidationError && /already used/.test(e.message));
  await cleanup(a, b);
});

// Dry runs only: removal is global, so a real publish here would delete other
// tests' rows.
test("a post whose file is gone shows as would-remove", opts, async () => {
  const dir = await contentDir();
  const [a, b] = [unique(), unique()];
  await syncPost(await writePost(dir, a, `slug: ${a}`), dir);
  await fs.rm(path.join(dir, "posts", a), { recursive: true });
  await writePost(dir, b, `slug: ${b}`);
  const result = await publishContent(dir, { dryRun: true });
  assert.ok(result.posts.some((i) => i.slug === a && i.action === "would-remove"));
  assert.ok(result.summary.wouldRemove >= 1);
  await cleanup(a);
});

test("an empty posts folder refuses to remove every post", opts, async () => {
  const dir = await contentDir();
  const a = unique();
  await syncPost(await writePost(dir, a, `slug: ${a}`), dir);
  await fs.rm(path.join(dir, "posts"), { recursive: true });
  await assert.rejects(publishContent(dir, { dryRun: true }), (e: Error) => e instanceof ValidationError && /No posts, pages or series found/.test(e.message));
  await cleanup(a);
});

async function writeFile(dir: string, rel: string, text: string): Promise<string> {
  const file = path.join(dir, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
  return file;
}
const pathRedirect = async (oldPath: string) => (await getSql()`select post_id, page_id, series_id from redirect where old_path = ${oldPath}`)[0];

test("a page renamed with previous_slugs keeps its row and redirects /old", opts, async () => {
  const dir = await contentDir();
  const [a, b] = [unique(), unique()];
  const first = await syncPage(await writeFile(dir, `pages/${a}.md`, `---\ntitle: A\nslug: ${a}\n---\n\nHi.\n`), dir);
  await fs.rm(path.join(dir, "pages", `${a}.md`));
  const moved = await syncPage(await writeFile(dir, `pages/${b}.md`, `---\ntitle: A\nslug: ${b}\nprevious_slugs: [${a}]\n---\n\nHi.\n`), dir);
  assert.equal(moved.id, first.id);
  assert.equal(moved.previousSlug, a);
  assert.equal((await pathRedirect(`/${a}`)).page_id, first.id);
  await getSql()`delete from page where id = ${first.id}`;
  assert.equal(await pathRedirect(`/${a}`), undefined);
});

test("a series renamed with previous_slugs keeps its row, its posts follow, and /series/old redirects", opts, async () => {
  const dir = await contentDir();
  const [s1, s2, p] = [unique(), unique(), unique()];
  const first = await syncSeries(await writeFile(dir, `series/${s1}.yml`, `slug: ${s1}\ntitle: S\n`), dir);
  await syncPost(await writePost(dir, p, `slug: ${p}\nseries: ${s1}\nseries_order: 1`), dir);
  await fs.rm(path.join(dir, "series", `${s1}.yml`));
  const moved = await syncSeries(await writeFile(dir, `series/${s2}.yml`, `slug: ${s2}\ntitle: S\nprevious_slugs: [${s1}]\n`), dir);
  assert.equal(moved.id, first.id);
  assert.equal((await pathRedirect(`/series/${s1}`)).series_id, first.id);
  // The post's series: line now names the new slug; it still points at the same row.
  await fs.writeFile(path.join(dir, "posts", p, "post.md"), `---\ntitle: T\nslug: ${p}\nseries: ${s2}\nseries_order: 1\n---\n\nBody.\n`);
  await syncPost(path.join(dir, "posts", p, "post.md"), dir);
  const [row] = await getSql()`select series_id from post where slug = ${p}`;
  assert.equal(String(row.series_id), first.id);
  await getSql()`delete from post where slug = ${p}`;
  await getSql()`delete from series where id = ${first.id}`;
});

test("a gone series that posts still use refuses removal", opts, async () => {
  const dir = await contentDir();
  const [s, p] = [unique(), unique()];
  await syncSeries(await writeFile(dir, `series/${s}.yml`, `slug: ${s}\ntitle: S\n`), dir);
  await syncPost(await writePost(dir, p, `slug: ${p}\nseries: ${s}\nseries_order: 1`), dir);
  // The series file goes, and the post file goes too: the post row would be
  // removed in a real publish, but a dry run keeps it, so the series is in use.
  await fs.rm(path.join(dir, "series"), { recursive: true });
  await fs.mkdir(path.join(dir, "series"));
  await writeFile(dir, "series/other.yml", `slug: ${unique()}\ntitle: O\n`);
  await assert.rejects(publishContent(dir, { dryRun: true }), (e: Error) => e instanceof ValidationError && /still belong to it/.test(e.message));
  await getSql()`delete from post where slug = ${p}`;
  await getSql()`delete from series where slug = ${s}`;
});

test("the redirect table allows exactly one target per row", opts, async () => {
  await assert.rejects(getSql()`insert into redirect (old_path) values (${"/" + unique()})`, /redirect_one_target/);
});

test("a dry run accepts posts that name a series renamed (or created) in the same publish", opts, async () => {
  const dir = await contentDir();
  const [s1, s2, p] = [unique(), unique(), unique()];
  await syncSeries(await writeFile(dir, `series/${s1}.yml`, `slug: ${s1}\ntitle: S\n`), dir);
  await syncPost(await writePost(dir, p, `slug: ${p}\nseries: ${s1}\nseries_order: 1`), dir);
  // What the Studio does on rename: new file with previous_slugs, posts rewritten.
  await fs.rm(path.join(dir, "series", `${s1}.yml`));
  await writeFile(dir, `series/${s2}.yml`, `slug: ${s2}\ntitle: S\nprevious_slugs: [${s1}]\n`);
  await fs.writeFile(path.join(dir, "posts", p, "post.md"), `---\ntitle: T\nslug: ${p}\nseries: ${s2}\nseries_order: 1\n---\n\nBody.\n`);
  const result = await publishContent(dir, { dryRun: true });
  assert.ok(result.series.some((i) => i.slug === s2 && i.action === "would-sync" && i.previousSlug === s1));
  assert.ok(result.posts.some((i) => i.slug === p && i.action === "would-sync"));
  // A series that is in neither the database nor the folder is still an error.
  await fs.writeFile(path.join(dir, "posts", p, "post.md"), `---\ntitle: T\nslug: ${p}\nseries: nowhere-${unique()}\nseries_order: 1\n---\n\nBody.\n`);
  await assert.rejects(publishContent(dir, { dryRun: true }), /Unknown series/);
  await getSql()`delete from post where slug = ${p}`;
  await getSql()`delete from series where slug = ${s1}`;
});
