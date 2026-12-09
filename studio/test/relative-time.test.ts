import { test } from "node:test";
import assert from "node:assert/strict";
import { relativeTime } from "../lib/relative-time.ts";

const now = new Date("2026-12-09T15:00:00");
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
const MIN = 60_000;

test("recent edits read in minutes and hours", () => {
  assert.equal(relativeTime(ago(20_000), now), "just now");
  assert.equal(relativeTime(ago(1 * MIN), now), "1 minute ago");
  assert.equal(relativeTime(ago(45 * MIN), now), "45 minutes ago");
  assert.equal(relativeTime(ago(60 * MIN), now), "1 hour ago");
  assert.equal(relativeTime(ago(5 * 60 * MIN), now), "5 hours ago");
});

test("older edits read in days, then as a date", () => {
  assert.equal(relativeTime("2026-12-08T09:00:00", now), "yesterday");
  assert.equal(relativeTime("2026-12-05T09:00:00", now), "4 days ago");
  assert.equal(relativeTime("2026-11-20T09:00:00", now), "20 Nov");
  assert.equal(relativeTime("2025-11-20T09:00:00", now), "20 Nov 2025");
});
