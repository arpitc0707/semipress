import { test } from "node:test";
import assert from "node:assert/strict";
import { highlightCss, sitePreviewHtml } from "../lib/site-preview.ts";

const DATA = {
  site_title: "Semis",
  author: "Arpit",
  hero: { headline: "Big <idea>", subheadline: "What it's about" },
  nav: [{ label: "About", href: "/about" }],
  footer: { copyright: "Semis", links: [{ label: "Privacy", href: "/privacy" }] },
  subscribe_url: "https://example.substack.com/subscribe",
  images: { logo: "assets/logo.png" },
};

test("every visible field is in the preview, tagged with its name", () => {
  const html = sitePreviewHtml(DATA, "<p>Me</p>", 2026);
  for (const field of ["images.logo", "home_label", "nav", "hero.headline", "hero.subheadline", "creator_bio", "subscribe_url", "author", "empty_state", "footer.links", "footer.copyright"]) {
    assert.match(html, new RegExp(`data-field="${field.replace(".", "\\.")}"`), field);
  }
  assert.match(html, /src="\/api\/asset\?path=assets%2Flogo\.png"/);
  assert.match(html, /© 2026 Semis/);
});

test("values are escaped and empty optional parts are left out", () => {
  const html = sitePreviewHtml({ site_title: "<b>x</b>", hero: { headline: "Big <idea>" } }, "", 2026);
  assert.match(html, /Big &lt;idea&gt;/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  for (const field of ["hero.subheadline", "creator_bio", "subscribe_url", "footer.links", "footer.copyright", "nav"]) {
    assert.doesNotMatch(html, new RegExp(`data-field="${field.replace(".", "\\.")}"`), field);
  }
});

test("highlight CSS targets only the focused field", () => {
  assert.equal(highlightCss(null), "");
  assert.match(highlightCss("hero.headline"), /^\[data-field="hero\.headline"\]\{outline/);
  assert.match(highlightCss(`x"]{}*{color:red`), /^\[data-field="xcolorred"\]/);
});
