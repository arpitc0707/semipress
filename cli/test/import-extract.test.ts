// cli/test/import-extract.test.ts
// Reading a public post's page: generic extraction plus the Substack adapter.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractArticle } from "../src/import/extract.js";
import { ValidationError } from "../src/errors.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "import");
const page = (name: string) => fs.readFileSync(path.join(dir, name), "utf8");

test("Substack: title, subtitle, date, slug, description and cover come from the page", () => {
  const a = extractArticle(page("substack-post.html"), "https://quiet.example/p/notes-from-the-quiet-desk?utm_source=x");
  assert.equal(a.platform, "substack");
  assert.equal(a.title, "Notes from the quiet desk");
  assert.equal(a.subtitle, "Why a small desk made me write more");
  assert.equal(a.slug, "notes-from-the-quiet-desk");
  assert.equal(a.description, "Why a small desk made me write more.");
  assert.equal(a.date, "2026-10-07T09:54:44.000Z");
  assert.match(a.coverImage ?? "", /cover_1456x1048\.jpeg/);
});

test("Substack: the body has the writing and none of the page's furniture", () => {
  const { bodyHtml } = extractArticle(page("substack-post.html"), "https://quiet.example/p/notes-from-the-quiet-desk");
  assert.match(bodyHtml, /<strong>It changed how I write<\/strong>/);
  assert.match(bodyHtml, /<h2[^>]*>Why a corner<\/h2>/);
  assert.match(bodyHtml, /<li>Less noise<\/li>/);
  assert.match(bodyHtml, /<pre><code>npm run semi -- publish<\/code><\/pre>/);
  assert.doesNotMatch(bodyHtml, /junk|<script|<button|<svg|<form|<iframe|Type your email|Subscribe/);
});

test("Substack: images use the original file, with the caption kept as italic text", () => {
  const { bodyHtml } = extractArticle(page("substack-post.html"), "https://quiet.example/p/x");
  assert.match(bodyHtml, /<img src="https:\/\/substack-post-media\.s3\.amazonaws\.com\/public\/images\/desk_1456x1048\.jpeg"/);
  assert.match(bodyHtml, /<p><em>My desk, in its corner\.<\/em><\/p>/);
});

test("Substack: relative links become absolute", () => {
  const { bodyHtml } = extractArticle(page("substack-post.html"), "https://quiet.example/p/x");
  assert.match(bodyHtml, /<a href="https:\/\/quiet\.example\/p\/another-post">another post<\/a>/);
});

test("Substack: buttons, the subscribe form and embeds are dropped and reported", () => {
  const { dropped } = extractArticle(page("substack-post.html"), "https://quiet.example/p/x");
  assert.ok(dropped.some((d) => /Button "Share"/.test(d)), dropped.join("|"));
  assert.ok(dropped.some((d) => /Subscribe form/.test(d)), dropped.join("|"));
  assert.ok(dropped.some((d) => /Embedded content.*youtube-nocookie\.com/.test(d)), dropped.join("|"));
});

test("generic: finds the article on a plain blog page, without navigation or footer", () => {
  const a = extractArticle(page("generic-post.html"), "https://plain.example/2025/why-i-stopped-using-meetings");
  assert.equal(a.platform, "generic");
  assert.equal(a.title, "Why I stopped using meetings");
  assert.equal(a.description, "A short case for writing things down.");
  assert.equal(a.date, "2025-03-02T08:00:00.000Z");
  assert.equal(a.slug, "why-i-stopped-using-meetings");
  assert.match(a.bodyHtml, /What I do instead/);
  assert.match(a.bodyHtml, /<img src="https:\/\/plain\.example\/img\/note\.png"/);
  assert.doesNotMatch(a.bodyHtml, /Archive|Privacy|Copyright/);
});

test("a paid-only post is refused with a plain message", () => {
  assert.throws(
    () => extractArticle(page("paywalled-substack.html"), "https://quiet.example/p/members-only"),
    (e: Error) => e instanceof ValidationError && /paid subscribers/.test(e.message) && /free post/.test(e.message),
  );
});

test("a page with no article in it says so, so the caller can try a real browser", () => {
  assert.throws(
    () => extractArticle(page("js-shell.html"), "https://app.example/"),
    (e: Error) => e instanceof ValidationError && (e as any).code === "no-article",
  );
});

test("a heading's own bold is dropped, and spaces inside bold or italics move outside it", () => {
  const { bodyHtml } = extractArticle(page("substack-post.html"), "https://quiet.example/p/x");
  assert.match(bodyHtml, /<h2>A bold heading<\/h2>/);
  assert.match(bodyHtml, /I believe <strong>a thing worth saying<\/strong> – <em>and so on<\/em> here\./);
});
