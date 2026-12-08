import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assertFolderName, createPost, listPosts, postPath, readPost } from "../lib/posts.ts";
import { listSeries } from "../lib/series.ts";
import { slugify } from "../lib/slug.ts";
import { StudioError } from "../lib/errors.ts";

async function tempContent(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-posts-"));
  await fs.mkdir(path.join(dir, "series"), { recursive: true });
  await fs.writeFile(path.join(dir, "series", "demo.yml"), "slug: demo\ntitle: Demo Series\n");
  return dir;
}

test("slugify makes URL-safe slugs", () => {
  assert.equal(slugify("Hello, World! Café"), "hello-world-cafe");
  assert.equal(slugify("  --  "), "");
});

test("folder names with path tricks are rejected", () => {
  for (const bad of ["../x", "a/b", "A", ""]) assert.throws(() => assertFolderName(bad), StudioError);
  assert.equal(postPath("/c", "ok-1"), path.join("/c", "posts", "ok-1", "post.md"));
});

test("creates a draft post and lists it", async () => {
  const dir = await tempContent();
  assert.deepEqual(await createPost(dir, { title: "My first post", slug: "my-first-post" }), { folder: "my-first-post" });
  const raw = await fs.readFile(postPath(dir, "my-first-post"), "utf8");
  assert.equal(raw, "---\ntitle: My first post\nslug: my-first-post\nstatus: draft\n---\n\n");
  const [item] = await listPosts(dir);
  assert.equal(item.title, "My first post");
  assert.equal(item.status, "draft");
  assert.equal(item.series, null);
  const read = await readPost(dir, "my-first-post");
  assert.equal(read.raw, raw);
  assert.equal(read.hash.length, 64);
});

test("refuses reserved, duplicate and invalid slugs, and existing folders", async () => {
  const dir = await tempContent();
  await createPost(dir, { title: "One", slug: "one" });
  await assert.rejects(createPost(dir, { title: "x", slug: "p" }), /reserved/);
  await assert.rejects(createPost(dir, { title: "x", slug: "Bad Slug" }), /lowercase/);
  await assert.rejects(createPost(dir, { title: "", slug: "empty" }), /Title is required/);
  await assert.rejects(createPost(dir, { title: "Again", slug: "one" }), /already uses/);
  await fs.mkdir(path.join(dir, "posts", "taken"), { recursive: true });
  await assert.rejects(createPost(dir, { title: "Taken", slug: "taken" }), /already exists/);
});

test("reading a missing post is a 404", async () => {
  const dir = await tempContent();
  await assert.rejects(readPost(dir, "nope"), (err: StudioError) => err.status === 404);
});

test("lists series for the series dropdown", async () => {
  const dir = await tempContent();
  assert.deepEqual(await listSeries(dir), [{ slug: "demo", title: "Demo Series" }]);
});

test("lists a post's series and its part number", async () => {
  const dir = await tempContent();
  await fs.mkdir(path.join(dir, "posts", "two"), { recursive: true });
  await fs.writeFile(postPath(dir, "two"), "---\ntitle: Two\nslug: two\nseries: basics\nseries_order: 2\n---\n");
  const [item] = await listPosts(dir);
  assert.equal(item.series, "basics");
  assert.equal(item.seriesOrder, 2);
});
