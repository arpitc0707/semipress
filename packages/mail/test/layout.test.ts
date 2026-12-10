import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MAIL_THEME, fontStack, renderMailLayout, type MailSite } from "../src/index.ts";

const site: MailSite = { title: "Field & Notes", url: "https://example.com", logoUrl: null, theme: DEFAULT_MAIL_THEME };

test("a site without a logo shows its escaped title, linked to the site", () => {
  const html = renderMailLayout({ site, body: "<p>Hi</p>" });
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<a href="https:\/\/example\.com"[^>]*><span[^>]*>Field &amp; Notes<\/span><\/a>/);
  assert.doesNotMatch(html, /<img/);
});

test("a logo replaces the title text, with the title as alt text", () => {
  const html = renderMailLayout({ site: { ...site, logoUrl: "https://cdn.example.com/logo.png" }, body: "" });
  assert.match(html, /<img src="https:\/\/cdn\.example\.com\/logo\.png" alt="Field &amp; Notes"/);
});

test("the body passes through untouched, placeholders included", () => {
  const body = '<p>Sign in: <a href="{{ .ConfirmationURL }}">link</a></p>';
  assert.ok(renderMailLayout({ site, body }).includes(body));
});

test("the footer has the reason, escaped, then the site address", () => {
  const html = renderMailLayout({ site, body: "", reason: "You joined <the> waitlist." });
  const reasonAt = html.indexOf("You joined &lt;the&gt; waitlist.");
  const addressAt = html.lastIndexOf(">example.com</a>");
  assert.ok(reasonAt > 0 && addressAt > reasonAt);
});

test("theme colours are used: background, text, accent for links, muted footer", () => {
  const theme = { fonts: DEFAULT_MAIL_THEME.fonts, colors: { text: "#111111", background: "#eeeeee", accent: "#cc0000", muted: "#777777" } };
  const html = renderMailLayout({ site: { ...site, theme }, body: '<a href="x">y</a>' });
  for (const c of ["#111111", "#eeeeee", "#cc0000", "#777777"]) assert.ok(html.includes(c), c);
  assert.match(html, /max-width:600px/);
});

test("no site address: no links to it, the title is plain text", () => {
  const html = renderMailLayout({ site: { ...site, url: null }, body: "" });
  assert.doesNotMatch(html, /href="null"/);
  assert.match(html, /Field &amp; Notes/);
});

test("font stacks fall back by family", () => {
  assert.equal(fontStack("Source Serif 4"), "'Source Serif 4', Georgia, 'Times New Roman', serif");
  assert.equal(fontStack("Inter"), "'Inter', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif");
  assert.equal(fontStack("PT Sans Serif"), "'PT Sans Serif', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif");
});
