// cli/test/errors.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyError,
  UsageError,
  ValidationError,
  ConfigError,
  NetworkError,
} from "../src/errors.ts";

test("classifies a UsageError as exit code 2", () => {
  const { type, exitCode } = classifyError(new UsageError("bad flags"));
  assert.equal(type, "usage");
  assert.equal(exitCode, 2);
});

test("classifies a ValidationError as exit code 3", () => {
  const { type, exitCode } = classifyError(new ValidationError("bad slug"));
  assert.equal(type, "validation");
  assert.equal(exitCode, 3);
});

test("classifies a ConfigError as exit code 4", () => {
  const { type, exitCode } = classifyError(new ConfigError("missing env var"));
  assert.equal(type, "config");
  assert.equal(exitCode, 4);
});

test("classifies a NetworkError as exit code 5", () => {
  const { type, exitCode } = classifyError(new NetworkError("upload failed"));
  assert.equal(type, "network");
  assert.equal(exitCode, 5);
});

test("classifies a Postgres unique-violation (code 23505) as a conflict, exit code 6", () => {
  const err = Object.assign(new Error("duplicate key value"), { code: "23505" });
  const { type, exitCode } = classifyError(err);
  assert.equal(type, "conflict");
  assert.equal(exitCode, 6);
});

test("classifies any other error carrying a .code as a network error, exit code 5", () => {
  const err = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
  const { type, exitCode } = classifyError(err);
  assert.equal(type, "network");
  assert.equal(exitCode, 5);
});

test("classifies a plain error with no .code as unexpected, exit code 1", () => {
  const { type, exitCode } = classifyError(new Error("boom"));
  assert.equal(type, "unexpected");
  assert.equal(exitCode, 1);
});

test("preserves the original error message", () => {
  const { message } = classifyError(new ValidationError('bad slug "api"'));
  assert.equal(message, 'bad slug "api"');
});
