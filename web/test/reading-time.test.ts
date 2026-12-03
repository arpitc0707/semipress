import { test } from "node:test";
import assert from "node:assert/strict";
import { computeReadingTime } from "../lib/reading-time.ts";

test("rounds up to the nearest minute", () => {
  const words = Array(250).fill("word").join(" ");
  const html = `<p>${words}</p>`;
  assert.equal(computeReadingTime(html), 2); // 250 / 200 = 1.25 -> 2
});

test("returns a minimum of 1 minute for very short posts", () => {
  assert.equal(computeReadingTime("<p>Hi.</p>"), 1);
});

test("strips HTML tags before counting words", () => {
  const html = "<h2>Heading</h2><p>One <strong>two</strong> three.</p>";
  assert.equal(computeReadingTime(html), 1);
});
