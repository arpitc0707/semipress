import { test } from "node:test";
import assert from "node:assert/strict";
import { statusOptions, statusValue } from "../lib/status.ts";

test("Status offers Draft and Published, and shows a missing status as Draft", () => {
  assert.deepEqual(statusOptions(undefined), ["draft", "published"]);
  assert.deepEqual(statusOptions("published"), ["draft", "published"]);
  assert.equal(statusValue(undefined), "draft");
  assert.equal(statusValue(""), "draft");
  assert.equal(statusValue("published"), "published");
});

test("a file that already says scheduled keeps that choice", () => {
  assert.deepEqual(statusOptions("scheduled"), ["draft", "scheduled", "published"]);
  assert.equal(statusValue("scheduled"), "scheduled");
});
