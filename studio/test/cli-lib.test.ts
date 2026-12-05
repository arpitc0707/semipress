import { test } from "node:test";
import assert from "node:assert/strict";
import { getSchema, publishContent, RESERVED_SLUGS } from "@semipress/cli/lib";

test("the Studio can import the CLI's public API", () => {
  assert.ok(getSchema().post.frontmatter.some((f) => f.name === "title"));
  assert.equal(typeof publishContent, "function");
  assert.ok(RESERVED_SLUGS.has("p"));
});
