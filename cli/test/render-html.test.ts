import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBody } from "../src/content/parse-markdown.ts";
import { renderHtml } from "../src/content/render-html.ts";

test("renders plain markdown to semantic HTML", () => {
  const tree = parseBody("## Heading\n\nA **bold** paragraph.\n");
  const html = renderHtml(tree, new Map());
  assert.match(html, /<h2 id="heading">Heading<\/h2>/);
  assert.match(html, /<strong>bold<\/strong>/);
});

test("gives headings stable slugified ids", () => {
  const tree = parseBody("## Why schema first\n\nSome text.\n");
  const html = renderHtml(tree, new Map());
  assert.match(html, /<h2 id="why-schema-first">Why schema first<\/h2>/);
});

test("renders a prompt directive as a blockquote with its title", () => {
  const tree = parseBody([':::prompt{title="Try this"}', "Do the thing.", ":::", ""].join("\n"));
  const html = renderHtml(tree, new Map());
  assert.match(html, /<blockquote class="prompt-block">/);
  assert.match(html, /Try this/);
  assert.match(html, /Do the thing\./);
});

test("renders a diagram directive as an img using the resolved public URL", () => {
  const tree = parseBody('::diagram{src="diagrams/x.html" alt="X" caption="Caption text"}\n');
  const html = renderHtml(tree, new Map([["diagrams/x.html", "https://example.com/x.png"]]));
  assert.match(html, /<img src="https:\/\/example\.com\/x\.png" alt="X" loading="lazy">/);
  assert.match(html, /Caption text/);
});

test("embeds explicit width and height on a diagram img when dimensions are known", () => {
  const tree = parseBody('::diagram{src="diagrams/x.html" alt="X" caption="Caption text"}\n');
  const html = renderHtml(
    tree,
    new Map([["diagrams/x.html", "https://example.com/x.png"]]),
    new Map([["diagrams/x.html", { width: 800, height: 450 }]]),
  );
  assert.match(
    html,
    /<img src="https:\/\/example\.com\/x\.png" alt="X" width="800" height="450" loading="lazy">/,
  );
});
