import { test } from "node:test";
import assert from "node:assert/strict";
import { htmlToText } from "../src/index.ts";

test("paragraphs become blank-line separated, breaks become newlines", () => {
  assert.equal(htmlToText("<p>One<br>two</p><p>Three</p>"), "One\ntwo\n\nThree");
});

test("links keep their targets", () => {
  assert.equal(htmlToText('<p>See <a href="https://x.com/a">the post</a>.</p>'), "See the post (https://x.com/a).");
});

test("a link whose text is its address isn't repeated", () => {
  assert.equal(htmlToText('<a href="https://x.com">https://x.com</a>'), "https://x.com");
});

test("list items become dashes; other tags are dropped; entities decoded", () => {
  assert.equal(htmlToText("<ul><li>A &amp; B</li><li><strong>C</strong></li></ul>"), "- A & B\n- C");
});

test("style and script contents are dropped", () => {
  assert.equal(htmlToText("<style>p{}</style><p>Hi</p><script>x()</script>"), "Hi");
});
