import { test } from "node:test";
import assert from "node:assert/strict";
import { searchLength } from "../lib/search-length.ts";

test("counts title and description against what search results show", () => {
  assert.deepEqual(searchLength("title", "Designing the database schema, the foundation of your app"), { count: 57, limit: 60, over: false });
  assert.deepEqual(searchLength("title", "x".repeat(61)), { count: 61, limit: 60, over: true });
  assert.deepEqual(searchLength("description", "  short  "), { count: 5, limit: 160, over: false });
  assert.deepEqual(searchLength("description", undefined), { count: 0, limit: 160, over: false });
  assert.equal(searchLength("subtitle", "anything"), null);
});

test("an emoji or accented letter counts once", () => {
  assert.equal(searchLength("title", "Café 🚀")!.count, 6);
});
