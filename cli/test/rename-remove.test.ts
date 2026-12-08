// cli/test/rename-remove.test.ts
// Renaming and removing posts. DB-gated like the other sync tests: run them
// only against a throwaway database, never a live publication's.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { syncPost } from "../src/sync/sync-post.ts";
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
const redirect = async (old: string) => (await getSql()`select post_id from post_slug_redirect where old_slug = ${old}`)[0];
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
  await assert.rejects(publishContent(dir, { dryRun: true }), (e: Error) => e instanceof ValidationError && /No post files found/.test(e.message));
  await cleanup(a);
});
