// cli/test/sync-post-images.test.ts
// Publishing a post that has images stored next to it. DB-gated like the other sync tests.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { syncPost } from "../src/sync/sync-post.ts";
import { getSql } from "../src/db.ts";
import { ValidationError } from "../src/errors.ts";

const RUN_DB_TESTS = Boolean(process.env.SUPABASE_DB_URL);
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

after(async () => {
  if (RUN_DB_TESTS) await getSql().end();
});

async function makePost(slug: string, body: string, images: Record<string, Buffer> = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-img-sync-"));
  const postDir = path.join(dir, "posts", slug);
  await fs.mkdir(path.join(postDir, "images"), { recursive: true });
  for (const [name, bytes] of Object.entries(images)) await fs.writeFile(path.join(postDir, "images", name), bytes);
  const postFile = path.join(postDir, "post.md");
  await fs.writeFile(postFile, ["---", `title: ${slug}`, `slug: ${slug}`, "status: published", "---", "", body, ""].join("\n"));
  return { dir, postFile };
}

test("uploads a post's images and publishes working addresses", { skip: !RUN_DB_TESTS }, async () => {
  const slug = "img-sync-basic";
  const { dir, postFile } = await makePost(slug, "![A photo](images/a.png)", { "a.png": PNG });
  const uploaded: string[] = [];
  const imageStore = async (i: { storagePath: string }) => {
    uploaded.push(i.storagePath);
    return `https://cdn.test/${i.storagePath}`;
  };
  const sql = getSql();
  try {
    const first = await syncPost(postFile, dir, { imageStore });
    assert.equal(first.action, "synced");
    assert.ok(first.sources.includes(path.join("posts", slug, "images", "a.png")));
    assert.equal(uploaded.length, 1);
    const [post] = await sql`select body_md, body_html from post where slug = ${slug}`;
    assert.match(post.body_html, new RegExp(`<img src="https://cdn\\.test/${uploaded[0]}" alt="A photo">`));
    assert.equal(post.body_md.trim(), `![A photo](https://cdn.test/${uploaded[0]})`);

    // Nothing changed: no new upload.
    assert.equal((await syncPost(postFile, dir, { imageStore })).action, "unchanged");
    assert.equal(uploaded.length, 1);

    // Replacing only the image's bytes republishes the post.
    await fs.writeFile(path.join(path.dirname(postFile), "images", "a.png"), Buffer.concat([PNG, Buffer.from([9])]));
    assert.equal((await syncPost(postFile, dir, { imageStore })).action, "synced");
    assert.equal(uploaded.length, 2);
    assert.notEqual(uploaded[0], uploaded[1]);
  } finally {
    await sql`delete from post where slug = ${slug}`;
  }
});

test("a dry run checks the images but uploads nothing", { skip: !RUN_DB_TESTS }, async () => {
  const { dir, postFile } = await makePost("img-sync-dry", "![x](images/a.png)", { "a.png": PNG });
  let calls = 0;
  const imageStore = async () => (calls++, "x");
  assert.equal((await syncPost(postFile, dir, { dryRun: true, imageStore })).action, "would-sync");
  assert.equal(calls, 0);

  const missing = await makePost("img-sync-missing", "![x](images/nope.png)");
  await assert.rejects(() => syncPost(missing.postFile, missing.dir, { dryRun: true, imageStore }), ValidationError);
});

test("web images are left alone and nothing is uploaded", { skip: !RUN_DB_TESTS }, async () => {
  const slug = "img-sync-web";
  const { dir, postFile } = await makePost(slug, "![x](https://example.com/x.png)");
  let calls = 0;
  const sql = getSql();
  try {
    await syncPost(postFile, dir, { imageStore: async () => (calls++, "x") });
    assert.equal(calls, 0);
    const [post] = await sql`select body_md from post where slug = ${slug}`;
    assert.equal(post.body_md.trim(), "![x](https://example.com/x.png)");
  } finally {
    await sql`delete from post where slug = ${slug}`;
  }
});
