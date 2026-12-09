import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyOnly, fieldsToFillOnPublish } from "../lib/publish-fill.ts";

test("setting status to published asks for the empty AI fields", () => {
  assert.deepEqual(fieldsToFillOnPublish("draft", "published", {}), ["answers", "faq"]);
  assert.deepEqual(fieldsToFillOnPublish(undefined, "published", { answers: ["Why?"], faq: [] }), ["faq"]);
  assert.deepEqual(fieldsToFillOnPublish("scheduled", "published", { answers: [" "], faq: null }), ["answers", "faq"]);
});

test("nothing to fill when both are set, or status isn't moving to published", () => {
  assert.deepEqual(fieldsToFillOnPublish("draft", "published", { answers: ["Why?"], faq: [{ q: "Q", a: "A" }] }), []);
  assert.deepEqual(fieldsToFillOnPublish("published", "published", {}), []);
  assert.deepEqual(fieldsToFillOnPublish("draft", "scheduled", {}), []);
});

test("a suggestion only fills fields that are still empty", () => {
  const current = { answers: ["Mine"], faq: [] };
  assert.deepEqual(emptyOnly(current, { answers: ["Theirs"], faq: [{ q: "Q", a: "A" }] }), { faq: [{ q: "Q", a: "A" }] });
  assert.deepEqual(emptyOnly(current, { answers: [], faq: [] }), {});
});
