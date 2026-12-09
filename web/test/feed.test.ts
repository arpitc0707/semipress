import { test } from "node:test";
import assert from "node:assert/strict";
import { absolutizeHtml, buildFeed } from "../lib/feed.ts";

const site = { siteTitle: "Semis & Co", description: "Data for everyone", author: "A. Writer" };

test("the feed lists posts with full, absolute HTML", () => {
  const xml = buildFeed("https://example.com", site, [
    {
      slug: "first",
      title: "First <post>",
      description: "About it",
      publishedAt: "2026-12-01T10:00:00Z",
      bodyHtml: '<p>See <a href="/about">about</a> and <a href="https://x.example/">x</a>.</p><img src="/a.png">',
    },
  ]);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<title>Semis &amp; Co<\/title>/);
  assert.match(xml, /<atom:link href="https:\/\/example.com\/feed" rel="self"/);
  assert.match(xml, /<title>First &lt;post&gt;<\/title>/);
  assert.match(xml, /<link>https:\/\/example.com\/p\/first<\/link>/);
  assert.match(xml, /<guid isPermaLink="true">https:\/\/example.com\/p\/first<\/guid>/);
  assert.match(xml, /<pubDate>Tue, 01 Dec 2026 10:00:00 GMT<\/pubDate>/);
  assert.match(xml, /<dc:creator>A. Writer<\/dc:creator>/);
  assert.match(xml, /<content:encoded><!\[CDATA\[<p>See <a href="https:\/\/example.com\/about">about<\/a> and <a href="https:\/\/x.example\/">x<\/a>.<\/p><img src="https:\/\/example.com\/a.png">\]\]><\/content:encoded>/);
  assert.match(xml, /<lastBuildDate>Tue, 01 Dec 2026 10:00:00 GMT<\/lastBuildDate>/);
});

test("an empty feed is still a valid channel", () => {
  const xml = buildFeed("https://example.com", { siteTitle: "S", description: null, author: null }, []);
  assert.match(xml, /<description>S<\/description>/);
  assert.doesNotMatch(xml, /<item>|lastBuildDate/);
});

test("CDATA can't be closed early by the post", () => {
  const xml = buildFeed("https://e.example", site, [{ slug: "s", title: "t", description: null, publishedAt: null, bodyHtml: "<p>a]]>b</p>" }]);
  assert.match(xml, /<!\[CDATA\[<p>a]]]]><!\[CDATA\[>b<\/p>]]>/);
});

test("protocol-relative and absolute addresses are left alone", () => {
  assert.equal(absolutizeHtml('<img src="//cdn.example/x.png"><a href="/p/y">', "https://e.example"), '<img src="//cdn.example/x.png"><a href="https://e.example/p/y">');
});
