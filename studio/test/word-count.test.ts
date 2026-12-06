import { test } from "node:test";
import assert from "node:assert/strict";
import { countWords } from "../lib/word-count.ts";

test("counts words, treating contractions and hyphenated words as one", () => {
  assert.equal(countWords("Hello, world! It's a well-known fact."), 6);
  assert.equal(countWords(""), 0);
  assert.equal(countWords("   \n\n  "), 0);
});

test("ignores Markdown syntax", () => {
  assert.equal(countWords("# A heading\n\n- one\n- two\n\n> quoted text\n\n**bold** and _italic_"), 9);
});

test("counts link text but not URLs, and skips images", () => {
  assert.equal(countWords("Read [the docs](https://example.com/some/long-path) today. ![A box](x.png)"), 4);
});

test("skips directive lines and HTML tags", () => {
  const md = [
    ':::prompt{title="A prompt"}',
    "Ask something.",
    ":::",
    "",
    '::diagram{src="diagrams/demo/box.svg" alt="A box" caption="A box diagram"}',
    "",
    '<div class="note">Hi there</div>',
  ].join("\n");
  assert.equal(countWords(md), 4);
});

test("counts words in other scripts and numbers", () => {
  assert.equal(countWords("Café 2026 naïve résumé"), 4);
});
