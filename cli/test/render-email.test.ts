// cli/test/render-email.test.ts
// The newsletter version of a post: plain semantic HTML only.
import { test } from "node:test";
import assert from "node:assert/strict";
import yaml from "js-yaml";
import { listDiagrams, renderEmailHtml, type EmailOptions } from "../src/content/render-email.ts";
import { isSiteUrl, parseSiteYml } from "../src/sync/sync-site.ts";

const BODY = [
  "## Why schemas",
  "",
  "Read [the about page](/about) or [elsewhere](https://example.com). Some **bold**, *italic* and `code`.",
  "",
  "- one",
  "- two",
  "",
  ':::prompt{title="Try this"}',
  "Ask Claude to draft a schema.",
  ":::",
  "",
  '::diagram{src="diagrams/erd/users.html" alt="Users table" caption="The users table"}',
  "",
  "::subscribe",
  "",
  '<div class="x" onclick="evil()">raw html</div>',
  "",
  '::diagram{src="diagrams/erd/orders.svg" alt="Orders"}',
  "",
  "```sql",
  "select 1;",
  "```",
].join("\n");

const opts = (over: Partial<EmailOptions> = {}): EmailOptions => ({
  mode: "full",
  body: BODY,
  summary: "A short *answer-first* summary.",
  diagram: "diagrams/erd/users.html",
  postUrl: "https://semis.example/p/why-schemas",
  siteUrl: "https://semis.example",
  siteTitle: "Semis",
  diagramUrl: (src) => `https://cdn.example/${src.replace(/^diagrams\//, "")}.png`,
  ...over,
});

test("lists a post's diagrams in order", () => {
  assert.deepEqual(listDiagrams(BODY), [
    { src: "diagrams/erd/users.html", alt: "Users table", caption: "The users table" },
    { src: "diagrams/erd/orders.svg", alt: "Orders", caption: "" },
  ]);
});

test("full post keeps plain formatting and converts prompts and diagrams", () => {
  const html = renderEmailHtml(opts());
  assert.match(html, /<h2>Why schemas<\/h2>/);
  assert.match(html, /<a href="https:\/\/semis\.example\/about">the about page<\/a>/);
  assert.match(html, /<a href="https:\/\/example\.com">elsewhere<\/a>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<ul>\n<li>one<\/li>/);
  assert.match(html, /<blockquote>\n<p><strong>Try this<\/strong><\/p>\n<p>Ask Claude to draft a schema\.<\/p>\n<\/blockquote>/);
  assert.match(html, /<figure style="text-align:center"><img src="https:\/\/cdn\.example\/erd\/users\.html\.png" alt="Users table"><figcaption style="text-align:center"><em>The users table<\/em><\/figcaption><\/figure>/);
  assert.match(html, /<figure style="text-align:center"><img src="https:\/\/cdn\.example\/erd\/orders\.svg\.png" alt="Orders"><\/figure>/);
  assert.match(html, /<pre><code class="language-sql">select 1;\n<\/code><\/pre>/);
  assert.match(html, /<a href="https:\/\/semis\.example\/p\/why-schemas">Read this on Semis<\/a><\/p>$/);
});

test("drops raw HTML, site-only directives and classes", () => {
  const html = renderEmailHtml(opts());
  assert.doesNotMatch(html, /raw html|onclick|<div|subscribe|prompt-block|<figure class/);
});

test("teaser is the summary, the chosen diagram and a link", () => {
  const html = renderEmailHtml(opts({ mode: "teaser" }));
  assert.equal(
    html,
    '<p>A short <em>answer-first</em> summary.</p>\n' +
      '<figure style="text-align:center"><img src="https://cdn.example/erd/users.html.png" alt="Users table"><figcaption style="text-align:center"><em>The users table</em></figcaption></figure>\n' +
      '<p><a href="https://semis.example/p/why-schemas">Read the full post →</a></p>',
  );
  assert.doesNotMatch(renderEmailHtml(opts({ mode: "teaser", diagram: null })), /<img/);
});

test("site_url must be an http(s) address with no path", () => {
  for (const ok of ["https://semis.example", "https://semis.example/", "http://localhost:3000"]) assert.ok(isSiteUrl(ok), ok);
  for (const bad of ["semis.example", "ftp://x.example", "https://x.example/blog", "https://x.example/?a=1", "javascript:alert(1)"]) {
    assert.ok(!isSiteUrl(bad), bad);
  }
  const base = { site_title: "T", hero: { headline: "H" } };
  assert.equal(parseSiteYml(yaml.dump({ ...base, site_url: "https://semis.example" }), "site.yml").site_url, "https://semis.example");
  assert.throws(() => parseSiteYml(yaml.dump({ ...base, site_url: "semis.example" }), "site.yml"), /"site_url"/);
});

test("a table becomes a bulleted list: first cell bold, later cells labelled when there are 3+ columns", () => {
  const two = renderEmailHtml(opts({ body: "| Symbol | Meaning |\n| :-: | :-: |\n| Two bars `\\|\\|` | Exactly one |\n| Circle and bar `o\\|` | Zero or one |\n" }));
  assert.doesNotMatch(two, /<table/);
  assert.match(two, /<ul>\n<li><strong>Two bars <code>\|\|<\/code><\/strong>: Exactly one<\/li>\n<li><strong>Circle and bar <code>o\|<\/code><\/strong>: Zero or one<\/li>\n<\/ul>/);
  const three = renderEmailHtml(opts({ body: "| Plan | Price | Seats |\n| --- | --- | --- |\n| Free | $0 | 1 |\n| Team | $8 | |\n" }));
  assert.match(three, /<li><strong>Free<\/strong>: Price: \$0; Seats: 1<\/li>/);
  assert.match(three, /<li><strong>Team<\/strong>: Price: \$8<\/li>/);
});
