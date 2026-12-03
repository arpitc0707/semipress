import { test } from "node:test";
import assert from "node:assert/strict";
import { extractToc } from "../lib/toc.ts";

test("extracts h2 and h3 headings with their ids", () => {
  const html = '<h2 id="intro">Intro</h2><p>Text.</p><h3 id="details">Details</h3>';
  const toc = extractToc(html);
  assert.deepEqual(toc, [
    { id: "intro", text: "Intro", level: 2 },
    { id: "details", text: "Details", level: 3 },
  ]);
});

test("ignores headings without an id", () => {
  const html = "<h2>No id</h2><p>Text.</p>";
  assert.deepEqual(extractToc(html), []);
});

test("returns an empty array for html with no headings", () => {
  assert.deepEqual(extractToc("<p>Just a paragraph.</p>"), []);
});
