import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { discoverMigrations, migrationSources, readMigrationDir, transactionProblem } from "../src/migrate/files.ts";
import { ConfigError } from "../src/errors.ts";

async function dir(files: Record<string, string>): Promise<string> {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "semi-migrations-"));
  for (const [name, body] of Object.entries(files)) await fs.writeFile(path.join(d, name), body);
  return d;
}

test("files are read in number order, with their source and contract flag", async () => {
  const d = await dir({ "0002_second.sql": "-- semipress: contract\nselect 2;", "0001_first.sql": "select 1;", ".DS_Store": "x" });
  const files = await readMigrationDir(d, "core");
  assert.deepEqual(files.map((f) => [f.source, f.name, f.number, f.contract]), [
    ["core", "0001_first", 1, false],
    ["core", "0002_second", 2, true],
  ]);
});

test("a missing folder has no migrations", async () => {
  assert.deepEqual(await readMigrationDir("/nonexistent/migrations", "core"), []);
});

test("a badly named file is an error that names it", async () => {
  for (const bad of ["1_first.sql", "0001_First.sql", "0001-first.sql", "0001_first.txt", "notes.md"]) {
    const d = await dir({ [bad]: "select 1;" });
    await assert.rejects(readMigrationDir(d, "core"), (e: Error) => e instanceof ConfigError && e.message.includes(bad) && /NNNN_description\.sql/.test(e.message), bad);
  }
});

test("two files with the same number are an error", async () => {
  const d = await dir({ "0001_a.sql": "select 1;", "0001_b.sql": "select 2;" });
  await assert.rejects(readMigrationDir(d, "core"), /have the number 0001: 0001_a\.sql and 0001_b\.sql/);
});

test("gaps in the numbering are fine", async () => {
  const d = await dir({ "0001_a.sql": "select 1;", "0005_b.sql": "select 2;" });
  assert.deepEqual((await readMigrationDir(d, "core")).map((f) => f.number), [1, 5]);
});

test("sources are read in the order given: core, then each extension", async () => {
  const core = await dir({ "0001_core.sql": "select 1;" });
  const a = await dir({ "0001_a.sql": "select 1;" });
  const b = await dir({ "0001_b.sql": "select 1;" });
  const files = await discoverMigrations([{ source: "core", dir: core }, { source: "b", dir: b }, { source: "a", dir: a }]);
  assert.deepEqual(files.map((f) => `${f.source}/${f.name}`), ["core/0001_core", "b/0001_b", "a/0001_a"]);
});

test("migrationSources puts core first; a missing extension package is an error only when strict", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "semi-root-"));
  const lax = await migrationSources(root, [{ id: "hello", package: "semipress-ext-hello" }], { strict: false });
  assert.deepEqual(lax.map((s) => s.source), ["core", "hello"]);
  assert.equal(lax[0].dir, path.join(root, "supabase", "migrations"));
  await assert.rejects(migrationSources(root, [{ id: "hello", package: "semipress-ext-hello" }], { strict: true }), /isn't in node_modules/);
  await fs.mkdir(path.join(root, "node_modules", "semipress-ext-hello"), { recursive: true });
  const strict = await migrationSources(root, [{ id: "hello", package: "semipress-ext-hello" }], { strict: true });
  assert.equal(strict[1].dir, path.join(root, "node_modules", "semipress-ext-hello", "migrations"));
});

test("a migration that manages its own transaction is refused", async () => {
  assert.equal(transactionProblem("create table a (id int);\nbegin;\ncommit;"), "it has its own begin, commit or rollback");
  assert.match(transactionProblem("  COMMIT ;") ?? "", /begin, commit or rollback/);
  assert.match(transactionProblem("create unique index concurrently i on t (c);") ?? "", /concurrently/);
  // A plpgsql block and comments are fine.
  assert.equal(transactionProblem("-- begin; commit;\ncreate function f() returns int language plpgsql as $$\nbegin\n  return 1;\nend;\n$$;"), null);
  const d = await dir({ "0001_bad.sql": "create table a (id int);\ncommit;\n" });
  await assert.rejects(readMigrationDir(d, "core"), (e: Error) => e instanceof ConfigError && e.message.includes("0001_bad.sql") && /own transaction/.test(e.message));
});
