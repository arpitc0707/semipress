import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeAdjacent,
  computePartLabel,
  getSeriesBySlug,
  getSeriesPosts,
} from "../lib/series.ts";
import { findPublishedPost } from "./helpers.ts";

const RUN_DB_TESTS = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

test("formats a part label", () => {
  assert.equal(computePartLabel(2, 4), "Part 2 of 4");
});

test("getSeriesBySlug returns a published series", { skip: !RUN_DB_TESTS }, async () => {
  const { series: expected } = await findPublishedPost({ inSeries: true });
  const series = await getSeriesBySlug(expected!.slug);
  assert.ok(series);
  assert.equal(series?.title, expected!.title);
});

test("getSeriesBySlug returns null for an unknown slug", { skip: !RUN_DB_TESTS }, async () => {
  const series = await getSeriesBySlug("does-not-exist");
  assert.equal(series, null);
});

test(
  "getSeriesPosts returns posts ordered by series_order",
  { skip: !RUN_DB_TESTS },
  async () => {
    const { series: expected } = await findPublishedPost({ inSeries: true });
    const series = await getSeriesBySlug(expected!.slug);
    assert.ok(series);
    const posts = await getSeriesPosts(series!.id);
    assert.ok(posts.length >= 1);
    const orders = posts.map((p) => p.seriesOrder);
    assert.deepEqual(orders, [...orders].sort((a, b) => a - b));
  },
);

const siblings = [
  { slug: "part-1", title: "Part One", seriesOrder: 1 },
  { slug: "part-2", title: "Part Two", seriesOrder: 2 },
  { slug: "part-3", title: "Part Three", seriesOrder: 3 },
];

test("finds prev and next for a middle post", () => {
  const { prev, next } = computeAdjacent(siblings, "part-2");
  assert.equal(prev?.slug, "part-1");
  assert.equal(next?.slug, "part-3");
});

test("returns null prev for the first post", () => {
  const { prev, next } = computeAdjacent(siblings, "part-1");
  assert.equal(prev, null);
  assert.equal(next?.slug, "part-2");
});

test("returns null next for the last post", () => {
  const { prev, next } = computeAdjacent(siblings, "part-3");
  assert.equal(prev?.slug, "part-2");
  assert.equal(next, null);
});

test("returns null for both when the slug isn't in the list", () => {
  const { prev, next } = computeAdjacent(siblings, "unknown");
  assert.equal(prev, null);
  assert.equal(next, null);
});
