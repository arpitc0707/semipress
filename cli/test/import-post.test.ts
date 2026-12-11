// cli/test/import-post.test.ts
// `semi import`: from a link to a post in the content folder. Network is faked.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { htmlToMarkdown } from "../src/import/to-markdown.js";
import { importPost, type ImportDeps } from "../src/import/import-post.js";
import { parseFrontmatter } from "../src/content/frontmatter.js";
import { loadPostImages } from "../src/content/post-images.js";
import { parseBody } from "../src/content/parse-markdown.js";
import { ValidationError, NetworkError } from "../src/errors.js";

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "import");
const page = (n: string) => fs.readFileSync(path.join(fixtures, n), "utf8");
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

const tmp = () => fsp.mkdtemp(path.join(os.tmpdir(), "semi-import-"));

function deps(over: Partial<ImportDeps> = {}): ImportDeps {
  return {
    fetchPage: async (url) => ({ html: page("substack-post.html"), url }),
    downloadImage: async () => ({ bytes: PNG, contentType: "image/jpeg" }),
    ...over,
  };
}

test("converts the common formatting to Markdown", async () => {
  const md = await htmlToMarkdown(
    '<h2>Head</h2><p>A <strong>bold</strong> and <em>soft</em> <a href="https://x.com/a">link</a>.</p><ul><li>One</li><li>Two</li></ul><blockquote><p>Q</p></blockquote><pre><code>code()</code></pre><hr><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>',
  );
  assert.match(md, /^## Head$/m);
  assert.match(md, /A \*\*bold\*\* and \*soft\* \[link\]\(https:\/\/x\.com\/a\)\./);
  assert.match(md, /^- One$/m);
  assert.match(md, /^> Q$/m);
  assert.match(md, /^```\ncode\(\)\n```$/m);
  assert.match(md, /^---$/m);
  assert.match(md, /\| A \|/);
});

test("imports a Substack post: Markdown, front matter, original date and the images stored with it", async () => {
  const dir = await tmp();
  const report = await importPost({ url: "https://quiet.example/p/notes-from-the-quiet-desk", contentDir: dir }, deps());
  assert.equal(report.slug, "notes-from-the-quiet-desk");
  assert.equal(report.platform, "substack");
  const file = path.join(dir, "posts", "notes-from-the-quiet-desk", "post.md");
  const { data, body } = parseFrontmatter(await fsp.readFile(file, "utf8"));
  assert.equal(data.title, "Notes from the quiet desk");
  assert.equal(data.subtitle, "Why a small desk made me write more");
  assert.equal(data.slug, "notes-from-the-quiet-desk");
  assert.equal(data.status, "published");
  assert.equal(new Date(data.publish_at as string).toISOString(), "2026-10-07T09:54:44.000Z");
  assert.match(body, /\*\*It changed how I write\*\*/);
  assert.match(body, /^## Why a corner$/m);
  assert.match(body, /!\[\]\(images\/desk_1456x1048\.jpeg\)/);
  assert.match(body, /^\*My desk, in its corner\.\*$/m);
  assert.doesNotMatch(body, /Subscribe|Share|substackcdn/);
  assert.deepEqual(report.images.saved.map((i) => i.file), ["images/desk_1456x1048.jpeg"]);
  // What publish will check: the post's images are all there and acceptable.
  const imgs = await loadPostImages(parseBody(body), dir, file);
  assert.equal(imgs.length, 1);
  assert.ok(report.dropped.some((d) => /Button "Share"/.test(d)));
});

test("--draft imports as a draft", async () => {
  const dir = await tmp();
  await importPost({ url: "https://quiet.example/p/x", contentDir: dir, draft: true }, deps());
  const { data } = parseFrontmatter(await fsp.readFile(path.join(dir, "posts", "x", "post.md"), "utf8"));
  assert.equal(data.status, "draft");
});

test("an image that can't be downloaded stays pointing at its original and is reported", async () => {
  const dir = await tmp();
  const report = await importPost(
    { url: "https://quiet.example/p/notes", contentDir: dir },
    deps({ downloadImage: async () => { throw new NetworkError("boom"); } }),
  );
  const body = await fsp.readFile(path.join(dir, "posts", "notes", "post.md"), "utf8");
  assert.match(body, /!\[\]\(https:\/\/substack-post-media\.s3\.amazonaws\.com/);
  assert.equal(report.images.kept.length, 1);
  assert.equal(report.images.saved.length, 0);
});

test("an image of an unsupported type stays where it is and is reported", async () => {
  const dir = await tmp();
  const report = await importPost(
    { url: "https://quiet.example/p/notes", contentDir: dir },
    deps({ downloadImage: async () => ({ bytes: Buffer.from("<svg/>"), contentType: "image/svg+xml" }) }),
  );
  assert.equal(report.images.kept.length, 1);
  assert.match(report.images.kept[0].reason, /PNG, JPG, GIF, WebP or AVIF/);
});

test("won't overwrite an existing post, and --slug picks another name", async () => {
  const dir = await tmp();
  const opts = { url: "https://quiet.example/p/notes", contentDir: dir };
  await importPost(opts, deps());
  await assert.rejects(importPost(opts, deps()), (e: Error) => e instanceof ValidationError && /already exists/.test(e.message) && /--slug/.test(e.message));
  const again = await importPost({ ...opts, slug: "notes-two" }, deps());
  assert.equal(again.slug, "notes-two");
  await fsp.access(path.join(dir, "posts", "notes-two", "post.md"));
});

test("rejects a bad or reserved slug before writing anything", async () => {
  const dir = await tmp();
  await assert.rejects(importPost({ url: "https://quiet.example/p/x", contentDir: dir, slug: "Bad Slug" }, deps()), ValidationError);
  await assert.rejects(importPost({ url: "https://quiet.example/p/x", contentDir: dir, slug: "api" }, deps()), ValidationError);
  assert.deepEqual(await fsp.readdir(dir), []);
});

test("a page that needs JavaScript is retried in a real browser when one is available", async () => {
  const dir = await tmp();
  let rendered = 0;
  const report = await importPost(
    { url: "https://quiet.example/p/js-post", contentDir: dir },
    deps({
      fetchPage: async (url) => ({ html: page("js-shell.html"), url }),
      renderPage: async (url) => (rendered++, { html: page("generic-post.html"), url }),
    }),
  );
  assert.equal(rendered, 1);
  assert.equal(report.title, "Why I stopped using meetings");
});

test("with no browser and no article, the error says what to try", async () => {
  const dir = await tmp();
  await assert.rejects(
    importPost({ url: "https://app.example/", contentDir: dir }, deps({ fetchPage: async (url) => ({ html: page("js-shell.html"), url }) })),
    /Couldn't find the post's text/,
  );
  assert.deepEqual(await fsp.readdir(dir), []);
});

test("a paid-only post writes nothing", async () => {
  const dir = await tmp();
  await assert.rejects(
    importPost({ url: "https://quiet.example/p/members-only", contentDir: dir }, deps({ fetchPage: async (url) => ({ html: page("paywalled-substack.html"), url }) })),
    /paid subscribers/,
  );
  assert.deepEqual(await fsp.readdir(dir), []);
});

test("two images whose names differ only in capitals don't overwrite each other", async () => {
  const dir = await tmp();
  const html = '<html><head><title>T</title></head><body><article><h1>T</h1><p>' + 'word '.repeat(80) + '</p><img src="https://x.example/Photo.png" alt=""><p>' + 'more '.repeat(80) + '</p><img src="https://x.example/photo.png" alt=""></article></body></html>';
  const report = await importPost(
    { url: "https://x.example/2026/cap-test", contentDir: dir },
    deps({ fetchPage: async (url) => ({ html, url }), downloadImage: async () => ({ bytes: PNG, contentType: "image/png" }) }),
  );
  assert.equal(new Set(report.images.saved.map((i) => i.file.toLowerCase())).size, 2);
});

test("a link with a broken percent sign doesn't crash the importer", async () => {
  const dir = await tmp();
  const report = await importPost({ url: "https://x.example/p/100%", contentDir: dir }, deps({ fetchPage: async (url) => ({ html: page("generic-post.html"), url }) }));
  assert.ok(report.slug.length > 0);
});
