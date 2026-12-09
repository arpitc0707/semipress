import { test } from "node:test";
import assert from "node:assert/strict";
import { firstImage, socialMetadata } from "../lib/social.ts";

const settings = { siteTitle: "Semis", description: "Data for everyone", socialImageUrl: "https://cdn.example/social.png" };

test("the homepage previews with the site title, description and image", () => {
  const meta = socialMetadata(settings, { path: "/" });
  assert.equal(meta.alternates?.canonical, "/");
  assert.deepEqual(meta.openGraph, {
    type: "website",
    url: "/",
    siteName: "Semis",
    title: "Semis",
    description: "Data for everyone",
    images: [{ url: "https://cdn.example/social.png" }],
  });
  assert.equal((meta.twitter as { card: string }).card, "summary_large_image");
  assert.deepEqual(meta.alternates?.types, { "application/rss+xml": [{ url: "/feed", title: "Semis" }] });
});

test("a post previews as an article with its own title, description and image", () => {
  const meta = socialMetadata(settings, {
    path: "/p/first",
    title: "First post",
    description: "About the first post",
    image: "https://cdn.example/diagram.png",
    type: "article",
    publishedTime: "2026-12-01T00:00:00Z",
  });
  assert.equal(meta.alternates?.canonical, "/p/first");
  assert.deepEqual(meta.openGraph, {
    type: "article",
    url: "/p/first",
    siteName: "Semis",
    title: "First post",
    description: "About the first post",
    images: [{ url: "https://cdn.example/diagram.png" }],
    publishedTime: "2026-12-01T00:00:00Z",
  });
});

test("without any image the card is the small kind", () => {
  const meta = socialMetadata({ ...settings, socialImageUrl: null }, { path: "/about", title: "About" });
  assert.equal((meta.twitter as { card: string }).card, "summary");
  assert.equal((meta.openGraph as { images?: unknown }).images, undefined);
});

test("a post's preview image is its first image", () => {
  assert.equal(firstImage('<p>x</p><figure><img src="https://a.example/1.png?x=1&amp;y=2" alt=""></figure><img src="2.png">'), "https://a.example/1.png?x=1&y=2");
  assert.equal(firstImage("<p>No pictures</p>"), null);
});

test("a post's preview carries its last-modified time", () => {
  const meta = socialMetadata(settings, { path: "/p/first", type: "article", publishedTime: "2026-12-01T00:00:00Z", modifiedTime: "2026-12-09T08:00:00Z" });
  assert.equal((meta.openGraph as { modifiedTime?: string }).modifiedTime, "2026-12-09T08:00:00Z");
  assert.equal((socialMetadata(settings, { path: "/" }).openGraph as { modifiedTime?: string }).modifiedTime, undefined);
});

test("a post's structured data gives Google its dates, author and image", async () => {
  const { articleJsonLd } = await import("../lib/social.ts");
  const json = articleJsonLd({
    url: "https://example.com/p/first",
    title: "First </script> post",
    description: "About it",
    image: "https://cdn.example/d.png",
    publishedTime: "2026-12-01T00:00:00Z",
    modifiedTime: "2026-12-09T08:00:00Z",
    author: "A. Writer",
    siteTitle: "Semis",
  });
  assert.doesNotMatch(json, /</);
  assert.deepEqual(JSON.parse(json), {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: "First </script> post",
    url: "https://example.com/p/first",
    mainEntityOfPage: "https://example.com/p/first",
    description: "About it",
    image: ["https://cdn.example/d.png"],
    datePublished: "2026-12-01T00:00:00Z",
    dateModified: "2026-12-09T08:00:00Z",
    author: { "@type": "Person", name: "A. Writer" },
    publisher: { "@type": "Organization", name: "Semis" },
  });
  const bare = JSON.parse(articleJsonLd({ url: "/p/x", title: "X", description: null, image: null, publishedTime: null, modifiedTime: null, author: null, siteTitle: null }));
  assert.deepEqual(Object.keys(bare), ["@context", "@type", "headline", "url", "mainEntityOfPage"]);
});
