// web/test/pages.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { getPageBySlug } from "../lib/pages.ts";

const RUN_DB_TESTS = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

test("getPageBySlug returns the real About page", { skip: !RUN_DB_TESTS }, async () => {
  const page = await getPageBySlug("about");
  assert.ok(page);
  assert.equal(page?.title, "About");
  assert.ok((page?.bodyHtml.length ?? 0) > 0);
});

test("getPageBySlug returns null for an unknown slug", { skip: !RUN_DB_TESTS }, async () => {
  const page = await getPageBySlug("does-not-exist");
  assert.equal(page, null);
});
