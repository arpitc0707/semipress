import { test } from "node:test";
import assert from "node:assert/strict";
import { getPostBySlug, getPublishedSlugs, getRecentPosts, getSeriesSiblings } from "../lib/posts.ts";
import { getRedirect } from "../lib/redirects.ts";
import { findPublishedPost } from "./helpers.ts";

const RUN_DB_TESTS = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

test("getPublishedSlugs includes the latest published post", { skip: !RUN_DB_TESTS }, async () => {
  const slugs = await getPublishedSlugs();
  const post = await findPublishedPost();
  assert.ok(slugs.includes(post.slug));
});

test("getPostBySlug returns the full row for a published post", { skip: !RUN_DB_TESTS }, async () => {
  const expected = await findPublishedPost({ inSeries: true });
  const post = await getPostBySlug(expected.slug);
  assert.ok(post);
  assert.equal(post?.slug, expected.slug);
  assert.ok((post?.body_html.length ?? 0) > 0);
  assert.ok(post?.series);
});

test("getPostBySlug returns null for an unknown slug", { skip: !RUN_DB_TESTS }, async () => {
  const post = await getPostBySlug("does-not-exist");
  assert.equal(post, null);
});

test(
  "getRecentPosts returns published posts ordered by publishedAt desc",
  { skip: !RUN_DB_TESTS },
  async () => {
    const posts = await getRecentPosts(10);
    assert.ok(posts.length >= 1);
    const latest = await findPublishedPost();
    assert.ok(posts.some((p) => p.slug === latest.slug));
    const dates = posts.map((p) => new Date(p.publishedAt).getTime());
    assert.deepEqual(dates, [...dates].sort((a, b) => b - a));
  },
);

test("getSeriesSiblings returns posts ordered by series_order", { skip: !RUN_DB_TESTS }, async () => {
  const post = await findPublishedPost({ inSeries: true });
  assert.ok(post.series_id);
  const siblings = await getSeriesSiblings(post.series_id!);
  assert.ok(siblings.length >= 1);
  const orders = siblings.map((s) => s.seriesOrder);
  assert.deepEqual(orders, [...orders].sort((a, b) => a - b));
});

test("getRedirect returns null for an address that was never renamed", { skip: !RUN_DB_TESTS }, async () => {
  assert.equal(await getRedirect("/p/does-not-exist"), null);
});
