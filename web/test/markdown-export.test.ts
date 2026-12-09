import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLlmsTxt, buildPostMarkdown, plainBody } from "../lib/markdown-export.ts";

const base = "https://example.com";

test("a diagram becomes an image with its public PNG and an italic caption", () => {
  const md = plainBody(
    'Before.\n\n::diagram{src="diagrams/schema/erd.html" alt="An ERD" caption="The v1 schema"}\n\nAfter.',
    base,
    new Map([["diagrams/schema/erd.html", "https://cdn.example/erd.png"]]),
  );
  assert.equal(md, "Before.\n\n![An ERD](https://cdn.example/erd.png)\n\n*The v1 schema*\n\nAfter.");
});

test("a diagram with no published PNG is left out rather than linking nowhere", () => {
  assert.equal(plainBody('A\n\n::diagram{src="diagrams/x/y.html" alt="Y"}\n\nB', base, new Map()), "A\n\nB");
});

test("a prompt becomes a blockquote led by its title", () => {
  const md = plainBody(':::prompt{title="Design my schema"}\nYou are a database designer.\n\nList the tables.\n:::', base, new Map());
  assert.equal(md, "> **Design my schema**\n>\n> You are a database designer.\n>\n> List the tables.");
});

test("site-relative links and images become absolute; others are left alone", () => {
  const md = plainBody("See [part 2](/p/part-2), [x](https://x.example/a) and ![i](/a.png).", base, new Map());
  assert.equal(md, "See [part 2](https://example.com/p/part-2), [x](https://x.example/a) and ![i](https://example.com/a.png).");
});

test("directive-looking text inside a code block is kept as written", () => {
  const body = '```\n::diagram{src="diagrams/a/b.html"}\n:::prompt\n```';
  assert.equal(plainBody(body, base, new Map()), body);
});

test("a post's Markdown carries its details, summary, questions and FAQ around the body", () => {
  const md = buildPostMarkdown(base, {
    slug: "schema",
    title: "Designing a schema",
    subtitle: "Why it matters",
    description: "Schema design basics",
    summary: "Schemas come first.",
    publishedAt: "2026-12-01T13:07:00Z",
    level: "beginner",
    series: { title: "Database design", order: 1 },
    author: "A. Writer",
    answers: ["What is a schema?", "What is an ERD?"],
    faq: [{ q: "What is a schema?", a: "How tables are structured." }],
    body: "Body text.",
  });
  assert.equal(
    md,
    [
      "---",
      'title: "Designing a schema"',
      'description: "Schema design basics"',
      "url: https://example.com/p/schema",
      "published: 2026-12-01",
      'author: "A. Writer"',
      "level: beginner",
      'series: "Database design"',
      "part: 1",
      "---",
      "",
      "# Designing a schema",
      "",
      "*Why it matters*",
      "",
      "**Summary:** Schemas come first.",
      "",
      "**This post answers:**",
      "",
      "- What is a schema?",
      "- What is an ERD?",
      "",
      "---",
      "",
      "Body text.",
      "",
      "## FAQ",
      "",
      "### What is a schema?",
      "",
      "How tables are structured.",
      "",
    ].join("\n"),
  );
});

test("a bare post has only what it has", () => {
  const md = buildPostMarkdown(base, {
    slug: "s",
    title: 'Say "hi"',
    subtitle: null,
    description: null,
    summary: null,
    publishedAt: null,
    level: null,
    series: null,
    author: null,
    answers: [],
    faq: [],
    body: "Text.",
  });
  assert.equal(md, ['---', 'title: "Say \\"hi\\""', "url: https://example.com/p/s", "---", "", '# Say "hi"', "", "---", "", "Text.", ""].join("\n"));
});

test("llms.txt gives the overview, then every post, series and page with a one-line description", () => {
  const txt = buildLlmsTxt(base, {
    siteTitle: "Semis",
    description: "Tech for non-engineers",
    publicationDescription: "A newsletter about building with AI",
    author: "A. Writer",
    posts: [
      { slug: "two", title: "Part 2", description: "Relationships", series: "Database design" },
      { slug: "one", title: "Part 1", description: null, series: null },
    ],
    series: [{ slug: "db", title: "Database design", blurb: "Schemas from scratch" }],
    pages: [{ slug: "about", title: "About", description: null }],
  });
  assert.equal(
    txt,
    [
      "# Semis",
      "",
      "> Tech for non-engineers",
      "",
      "A newsletter about building with AI",
      "",
      "Written by A. Writer. Each post below links to a plain Markdown version; the same address without .md is the web page.",
      "",
      "## Posts",
      "",
      "- [Part 2](https://example.com/p/two.md): Relationships (series: Database design)",
      "- [Part 1](https://example.com/p/one.md)",
      "",
      "## Series",
      "",
      "- [Database design](https://example.com/series/db): Schemas from scratch",
      "",
      "## Pages",
      "",
      "- [About](https://example.com/about)",
      "",
    ].join("\n"),
  );
});

test("llms.txt skips empty sections and falls back to the publication description", () => {
  const txt = buildLlmsTxt(base, { siteTitle: "S", description: null, publicationDescription: "About S", author: null, posts: [], series: [], pages: [] });
  assert.equal(txt, "# S\n\n> About S\n");
});
