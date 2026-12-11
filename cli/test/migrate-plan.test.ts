import { test } from "node:test";
import assert from "node:assert/strict";
import { checksumOf, isContract, type MigrationFile } from "../src/migrate/files.ts";
import { planRun, statusOf } from "../src/migrate/plan.ts";

const file = (source: string, number: number, sql = "select 1;", name = `${String(number).padStart(4, "0")}_x`): MigrationFile => ({
  source,
  name,
  number,
  path: `/m/${source}/${name}.sql`,
  sql,
  checksum: checksumOf(sql),
  contract: isContract(sql),
});
const record = (f: MigrationFile) => ({ source: f.source, name: f.name, checksum: f.checksum });

test("checksums ignore line endings", () => {
  assert.equal(checksumOf("a\r\nb\r\n"), checksumOf("a\nb\n"));
  assert.notEqual(checksumOf("a\nb\n"), checksumOf("a\nc\n"));
});

test("a contract migration says so on its first line, and only there", () => {
  assert.equal(isContract("-- semipress: contract\nalter table t drop column c;"), true);
  assert.equal(isContract("--semipress:contract\r\nselect 1;"), true);
  assert.equal(isContract("﻿-- Semipress: Contract\nselect 1;"), true);
  assert.equal(isContract("-- 0009.sql\n-- semipress: contract\nselect 1;"), false);
  assert.equal(isContract("select 1; -- semipress: contract"), false);
});

test("status splits applied from pending and is quiet when nothing is wrong", () => {
  const [a, b, c] = [file("core", 1), file("core", 2), file("core", 3)];
  const s = statusOf([a, b, c], [record(a), record(b)]);
  assert.deepEqual(s.applied.map((f) => f.number), [1, 2]);
  assert.deepEqual(s.pending.map((f) => f.number), [3]);
  assert.deepEqual(s.warnings, []);
});

test("status warns about a changed file, a missing file and an out-of-order one", () => {
  const original = file("core", 2, "select 1;");
  const edited = file("core", 2, "select 2;");
  const early = file("core", 1);
  const gone = file("hello", 1, "select 3;", "0001_note");
  const s = statusOf([edited, early], [record(original), record(gone)]);
  assert.deepEqual(s.pending.map((f) => f.number), [1]);
  assert.deepEqual(s.warnings, [
    "core/0002_x was changed after it was applied. Never edit an applied migration; add a new one instead.",
    "hello/0001_note is recorded as applied, but its file wasn't found.",
    "core/0001_x is numbered lower than core/0002_x, which is already applied, so it will be applied out of order.",
  ]);
});

test("numbers are compared within a source", () => {
  const core = file("core", 5);
  const ext = file("hello", 1, "select 1;", "0001_note");
  assert.deepEqual(statusOf([core, ext], [record(core)]).warnings, []);
});

const contract = (n: number) => file("core", n, "-- semipress: contract\nalter table t drop column c;");

test("a database in use stops before the first contract migration", () => {
  const pending = [file("core", 1), contract(2), file("core", 3)];
  const plan = planRun(pending, { inUse: true, contract: false });
  assert.deepEqual(plan.toApply.map((f) => f.number), [1]);
  assert.deepEqual(plan.heldBack.map((f) => f.number), [2, 3]);
});

test("a brand-new database holds nothing back", () => {
  const pending = [file("core", 1), contract(2), file("core", 3)];
  assert.deepEqual(planRun(pending, { inUse: false, contract: false }).heldBack, []);
});

test("--contract lifts the hold", () => {
  const plan = planRun([contract(2), file("core", 3)], { inUse: true, contract: true });
  assert.deepEqual(plan.toApply.map((f) => f.number), [2, 3]);
  assert.deepEqual(plan.heldBack, []);
});

test("nothing pending, or no contract migration, means nothing is held back", () => {
  assert.deepEqual(planRun([], { inUse: true, contract: false }), { toApply: [], heldBack: [] });
  assert.equal(planRun([file("core", 1)], { inUse: true, contract: false }).toApply.length, 1);
});

test("a recorded migration of a source that is no longer installed doesn't warn", () => {
  const core = file("core", 1);
  const gone = file("hello", 1, "select 3;", "0001_note");
  const known = new Set(["core"]);
  assert.deepEqual(statusOf([core], [record(core), record(gone)], known).warnings, []);
  assert.equal(statusOf([core], [record(core), record(gone)]).warnings.length, 1);
  assert.equal(statusOf([core], [record(core), record(file("core", 2))], known).warnings.length, 1);
});
