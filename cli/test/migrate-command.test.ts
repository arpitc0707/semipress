import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMigrate, migrateJson, parseMigrateArgs } from "../src/migrate/command.ts";
import type { MigrateResult } from "../src/migrate/run.ts";
import { UsageError } from "../src/errors.ts";

const result = (over: Partial<MigrateResult> = {}): MigrateResult => ({
  mode: "apply", dryRun: false, tracked: true, applied: [], pending: [], heldBack: [], warnings: [], ...over,
});
const ref = (source: string, name: string) => ({ source, name });

test("flags are parsed, and bad combinations are usage errors", () => {
  assert.deepEqual(parseMigrateArgs([]), { help: false, json: false, dryRun: false, baseline: false, contract: false, extensions: [] });
  assert.deepEqual(parseMigrateArgs(["--baseline", "--through", "0003", "--json"]), { help: false, json: true, dryRun: false, baseline: true, contract: false, through: 3, extensions: [] });
  assert.deepEqual(parseMigrateArgs(["--baseline", "--extension", "hello", "--extension", "other"]).extensions, ["hello", "other"]);
  assert.equal(parseMigrateArgs(["-h"]).help, true);
  for (const bad of [["--through", "0003"], ["--baseline", "--contract"], ["--extension", "hello"], ["--baseline", "--extension"], ["--baseline", "--extension", "x", "--through", "1"], ["--baseline", "--through"], ["--baseline", "--through", "x"], ["--nope"]]) {
    assert.throws(() => parseMigrateArgs(bad), UsageError, bad.join(" "));
  }
});

test("output: applied, up to date, dry run and held back", () => {
  assert.deepEqual(formatMigrate(result({ applied: [ref("core", "0001_a"), ref("hello", "0001_note")] })), [
    "core/0001_a  applied",
    "hello/0001_note  applied",
    "\nDone. 2 migrations applied.",
  ]);
  assert.deepEqual(formatMigrate(result()), ["The database is up to date."]);
  assert.deepEqual(formatMigrate(result({ dryRun: true, pending: [ref("core", "0002_b")] })), [
    "core/0002_b  would apply",
    "\nDry run: 1 migration would be applied. Nothing was written.",
  ]);
  const held = formatMigrate(result({ heldBack: [ref("core", "0003_drop")] }));
  assert.equal(held[0], "core/0003_drop  waiting");
  assert.match(held[1], /migrate --contract/);
  assert.equal(held[2], "\nDone. 0 migrations applied, 1 waiting.");
});

test("output: baseline and warnings", () => {
  const lines = formatMigrate(result({ mode: "baseline", applied: [ref("core", "0001_a")], warnings: ["core/0001_a was changed after it was applied."] }));
  assert.equal(lines[0], "core/0001_a  marked as applied");
  assert.match(lines[1], /Marked 1 migration as applied\. Nothing was run/);
  assert.equal(lines[2], "Warning: core/0001_a was changed after it was applied.");
});

test("JSON has the documented shape", () => {
  assert.deepEqual(migrateJson(result({ applied: [ref("core", "0001_a")], warnings: ["w"] })), {
    ok: true, command: "migrate", mode: "apply", dryRun: false, tracked: true,
    applied: [{ source: "core", name: "0001_a" }], pending: [], heldBack: [], warnings: [{ message: "w" }],
  });
});
