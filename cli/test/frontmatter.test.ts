import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFrontmatter } from "../src/content/frontmatter.ts";

test("splits YAML frontmatter from the body", () => {
  const raw = [
    "---",
    "title: Hello",
    "topics: [a, b]",
    "---",
    "",
    "# Body starts here",
    "",
  ].join("\n");

  const { data, body } = parseFrontmatter(raw);
  assert.equal(data.title, "Hello");
  assert.deepEqual(data.topics, ["a", "b"]);
  assert.equal(body.trim(), "# Body starts here");
});

test("throws a clear error when frontmatter is missing", () => {
  assert.throws(() => parseFrontmatter("just a body, no frontmatter"), /frontmatter/i);
});
