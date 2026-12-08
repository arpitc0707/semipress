import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRobots, buildSitemap, siteBase, TRAINING_CRAWLERS } from "../lib/seo.ts";

const headers = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

test("robots.txt allows search crawlers, blocks training crawlers and points at the sitemap", () => {
  const robots = buildRobots("https://example.com");
  assert.deepEqual(robots.rules, [
    { userAgent: "*", allow: "/" },
    { userAgent: ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot"], disallow: "/" },
  ]);
  assert.equal(robots.sitemap, "https://example.com/sitemap.xml");
  assert.ok(!TRAINING_CRAWLERS.includes("Googlebot"));
});

test("the sitemap lists home, posts, series and pages with when each changed", () => {
  const map = buildSitemap("https://example.com", {
    posts: [{ slug: "first", updatedAt: "2026-12-01T00:00:00Z" }],
    pages: [{ slug: "about", updatedAt: "2026-12-05T00:00:00Z" }],
    series: [{ slug: "basics", updatedAt: "2026-11-01T00:00:00Z" }],
  });
  assert.deepEqual(
    map.map((entry) => [entry.url, (entry.lastModified as Date).toISOString()]),
    [
      ["https://example.com/", "2026-12-05T00:00:00.000Z"],
      ["https://example.com/p/first", "2026-12-01T00:00:00.000Z"],
      ["https://example.com/series/basics", "2026-11-01T00:00:00.000Z"],
      ["https://example.com/about", "2026-12-05T00:00:00.000Z"],
    ],
  );
  assert.deepEqual(buildSitemap("https://example.com", { posts: [], pages: [], series: [] }), [{ url: "https://example.com/" }]);
});

test("the base address is site_url, else the request's own address", () => {
  assert.equal(siteBase("https://example.com/", headers({ host: "other.example" })), "https://example.com");
  assert.equal(siteBase(null, headers({ host: "localhost:3000" })), "http://localhost:3000");
  assert.equal(siteBase(null, headers({ host: "x.vercel.app" })), "https://x.vercel.app");
  assert.equal(
    siteBase(null, headers({ host: "internal", "x-forwarded-host": "preview.example", "x-forwarded-proto": "https" })),
    "https://preview.example",
  );
});
