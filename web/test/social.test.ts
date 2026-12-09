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
