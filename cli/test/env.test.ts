// cli/test/env.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { requireEnv } from "../src/env.ts";
import { ConfigError } from "../src/errors.ts";

test("throws a ConfigError naming the missing variable", () => {
  delete process.env.SEMI_TEST_VAR_XYZ;
  assert.throws(() => requireEnv("SEMI_TEST_VAR_XYZ"), (err: unknown) => {
    assert.ok(err instanceof ConfigError);
    assert.match((err as Error).message, /SEMI_TEST_VAR_XYZ/);
    return true;
  });
});

test("returns the value when the variable is set", () => {
  process.env.SEMI_TEST_VAR_XYZ = "hello";
  assert.equal(requireEnv("SEMI_TEST_VAR_XYZ"), "hello");
  delete process.env.SEMI_TEST_VAR_XYZ;
});
