// cli/test/post-images.test.ts
// Images stored next to a post: finding them, checking them, and addressing them.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseBody } from "../src/content/parse-markdown.js";
import {
  collectLocalImages,
  loadPostImages,
  postImageUrl,
  rewriteImageUrls,
  rewriteImageMarkdown,
} from "../src/content/post-images.js";
import { ValidationError } from "../src/errors.js";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

async function setup(files: Record<string, Buffer | string> = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-img-"));
  const postDir = path.join(dir, "posts", "hello");
  await fs.mkdir(postDir, { recursive: true });
  for (const [rel, bytes] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(postDir, rel)), { recursive: true });
    await fs.writeFile(path.join(postDir, rel), bytes);
  }
  return { dir, postFile: path.join(postDir, "post.md") };
}

test("finds only local images, not web, root-relative or data addresses", () => {
  const tree = parseBody(
    "![a](images/a.png)\n\n![b](https://x.com/b.png)\n\n![c](/c.png)\n\n![d](//x.com/d.png)\n\n![e](data:image/png;base64,AAAA)\n\n![f](./images/f.png)",
  );
  assert.deepEqual(collectLocalImages(tree).map((r) => r.url), ["images/a.png", "./images/f.png"]);
});

test("loads each image once with its bytes, hash, type and public address", async () => {
  const { dir, postFile } = await setup({ "images/a.png": PNG });
  const tree = parseBody("![one](images/a.png)\n\n![two](images/a.png)");
  const images = await loadPostImages(tree, dir, postFile);
  assert.equal(images.length, 1);
  assert.equal(images[0].rel, "posts/hello/images/a.png");
  assert.equal(images[0].contentType, "image/png");
  assert.match(images[0].storagePath, /^[0-9a-f]{16}\.png$/);
  assert.equal(
    postImageUrl("https://abc.supabase.co/", images[0].storagePath),
    `https://abc.supabase.co/storage/v1/object/public/post-images/${images[0].storagePath}`,
  );
});

test("the same bytes get the same address, different bytes a different one", async () => {
  const { dir, postFile } = await setup({ "a.png": PNG, "b.png": PNG, "c.png": Buffer.concat([PNG, Buffer.from([1])]) });
  const imgs = await loadPostImages(parseBody("![](a.png) ![](b.png) ![](c.png)"), dir, postFile);
  assert.equal(imgs[0].storagePath, imgs[1].storagePath);
  assert.notEqual(imgs[0].storagePath, imgs[2].storagePath);
});

test("says which image is missing", async () => {
  const { dir, postFile } = await setup();
  await assert.rejects(
    loadPostImages(parseBody("![x](images/gone.png)"), dir, postFile),
    (e: Error) => e instanceof ValidationError && /images\/gone\.png/.test(e.message) && /post\.md/.test(e.message),
  );
});

test("refuses an image outside the post's own folder", async () => {
  const { dir, postFile } = await setup();
  await fs.writeFile(path.join(dir, "secret.png"), PNG);
  await assert.rejects(loadPostImages(parseBody("![x](../../secret.png)"), dir, postFile), /inside the post's own folder/);
});

test("refuses types other than png, jpg, gif, webp and avif", async () => {
  const { dir, postFile } = await setup({ "a.svg": "<svg/>", "b.pdf": "x" });
  await assert.rejects(loadPostImages(parseBody("![x](a.svg)"), dir, postFile), /PNG, JPG, GIF, WebP or AVIF/);
  await assert.rejects(loadPostImages(parseBody("![x](b.pdf)"), dir, postFile), /PNG, JPG, GIF, WebP or AVIF/);
});

test("refuses an image over 10 MB", async () => {
  const { dir, postFile } = await setup({ "big.png": Buffer.alloc(10 * 1024 * 1024 + 1) });
  await assert.rejects(loadPostImages(parseBody("![x](big.png)"), dir, postFile), /10 MB/);
});

test("handles percent-encoded file names", async () => {
  const { dir, postFile } = await setup({ "my photo.png": PNG });
  const imgs = await loadPostImages(parseBody("![x](my%20photo.png)"), dir, postFile);
  assert.equal(imgs[0].rel, "posts/hello/my photo.png");
});

test("rewrites the tree and the Markdown text to the public addresses", async () => {
  const { dir, postFile } = await setup({ "images/a.png": PNG });
  const body = "Before\n\n![The alt, (a.png)](images/a.png \"A title\")\n\nAfter ![i](images/a.png)";
  const tree = parseBody(body);
  const refs = collectLocalImages(tree);
  const images = await loadPostImages(tree, dir, postFile);
  const urls = new Map(images.map((i) => [i.url, "https://cdn.test/a.png"]));
  const md = rewriteImageMarkdown(body, refs, urls);
  assert.equal(md, 'Before\n\n![The alt, (a.png)](https://cdn.test/a.png "A title")\n\nAfter ![i](https://cdn.test/a.png)');
  rewriteImageUrls(tree, urls);
  assert.deepEqual(collectLocalImages(tree), []);
});

test("refuses an image that is a shortcut to a file outside the post's folder", async () => {
  const { dir, postFile } = await setup({ "images/real.png": PNG });
  await fs.writeFile(path.join(dir, "private.png"), PNG);
  await fs.symlink(path.join(dir, "private.png"), path.join(path.dirname(postFile), "images", "link.png"));
  await assert.rejects(loadPostImages(parseBody("![x](images/link.png)"), dir, postFile), /shortcut to a file outside/);
  assert.equal((await loadPostImages(parseBody("![x](images/real.png)"), dir, postFile)).length, 1);
});
