import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readPostImage, resolvePostImage } from "../lib/post-images.ts";
import { renderPreview } from "../lib/preview.ts";
import { buildNewsletter } from "../lib/newsletter.ts";
import { StudioError } from "../lib/errors.ts";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

async function content(body: string, images: Record<string, Buffer> = { "a.png": PNG }) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-post-images-"));
  await fs.writeFile(path.join(dir, "site.yml"), "site_title: S\nsite_url: https://s.example\nhero:\n  headline: H\n");
  const postDir = path.join(dir, "posts", "hello");
  await fs.mkdir(path.join(postDir, "images"), { recursive: true });
  for (const [name, bytes] of Object.entries(images)) await fs.writeFile(path.join(postDir, "images", name), bytes);
  await fs.writeFile(path.join(postDir, "post.md"), ["---", "title: Hello", "slug: hello", "status: published", "---", "", body, ""].join("\n"));
  return dir;
}

test("serves an image from the post's folder", async () => {
  const dir = await content("x");
  const { bytes, type } = await readPostImage(dir, "hello", "images/a.png");
  assert.equal(type, "image/png");
  assert.deepEqual(bytes, PNG);
});

test("refuses anything outside the post's folder or not an image", async () => {
  const dir = await content("x");
  for (const bad of ["../../../site.yml", "../../hello/../../site.yml", "images/a.svg", "post.md"]) {
    assert.throws(() => resolvePostImage(dir, "hello", bad), StudioError, bad);
  }
  assert.throws(() => resolvePostImage(dir, "../hello", "images/a.png"), StudioError);
  await assert.rejects(readPostImage(dir, "hello", "images/gone.png"), StudioError);
});

test("the preview points a post's images at the Studio, and leaves web images alone", async () => {
  const dir = await content("![A](images/a.png)\n\n![B](https://x.example/b.png)");
  const html = await renderPreview("![A](images/a.png)\n\n![B](https://x.example/b.png)", dir, "hello");
  assert.match(html, /src="\/api\/post-image\?folder=hello&#x26;path=images%2Fa\.png&#x26;v=\d+"/);
  assert.match(html, /src="https:\/\/x\.example\/b\.png"/);
});

test("the full email uses the public addresses, and warns when they aren't online yet", async () => {
  const dir = await content("![A](images/a.png)");
  const env = { supabaseUrl: "https://abc.supabase.co", checkOnline: async () => false };
  const email = await buildNewsletter(dir, "hello", { mode: "full" }, env);
  assert.match(email.html, /<img src="https:\/\/abc\.supabase\.co\/storage\/v1\/object\/public\/post-images\/[0-9a-f]{16}\.png" alt="A">/);
  assert.ok(email.warnings.some((w) => /images aren't online yet/.test(w) && /images\/a\.png/.test(w)));
  const online = await buildNewsletter(dir, "hello", { mode: "full" }, { ...env, checkOnline: async () => true });
  assert.ok(!online.warnings.some((w) => /aren't online/.test(w)));
});

test("a missing image is a warning, not a crash", async () => {
  const dir = await content("![A](images/nope.png)", {});
  const email = await buildNewsletter(dir, "hello", { mode: "full" }, { supabaseUrl: "https://abc.supabase.co", checkOnline: async () => true });
  assert.ok(email.warnings.some((w) => /nope\.png/.test(w)));
});

test("refuses an image that is a shortcut to a file outside the post's folder", async () => {
  const dir = await content("x");
  await fs.writeFile(path.join(dir, "private.png"), PNG);
  await fs.symlink(path.join(dir, "private.png"), path.join(dir, "posts", "hello", "images", "link.png"));
  await assert.rejects(readPostImage(dir, "hello", "images/link.png"), StudioError);
  assert.equal((await readPostImage(dir, "hello", "images/a.png")).type, "image/png");
});
