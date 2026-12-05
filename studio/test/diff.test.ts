import { test } from "node:test";
import assert from "node:assert/strict";
import { diffFrontmatter } from "../lib/diff.ts";

test("reports changed, added and removed keys", () => {
  const before = { title: "A", topics: ["x"], status: "draft" };
  const after = { title: "B", topics: [], status: "draft", subtitle: "S" };
  assert.deepEqual(diffFrontmatter(before, after), { title: "B", topics: null, subtitle: "S" });
});

test("treats empty values as absent", () => {
  assert.deepEqual(diffFrontmatter({ subtitle: "" }, { subtitle: null }), {});
  assert.deepEqual(diffFrontmatter({}, { answers: [] }), {});
});
