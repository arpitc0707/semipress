import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { applyMigration, baseline, checkMigrations, migrate, readTracking } from "../src/migrate/run.ts";
import { discoverMigrations, readMigrationDir, type MigrationSource } from "../src/migrate/files.ts";
import { ConfigError } from "../src/errors.ts";

// Each test makes its own empty database on the server SUPABASE_DB_URL points at,
// so run these only against a throwaway Postgres (never a live publication's).
const URL_ = process.env.SUPABASE_DB_URL;
const RUN = Boolean(URL_);
const CORE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations");

type Db = ReturnType<typeof postgres>;

async function withDatabase(fn: (sql: Db, open: () => Db) => Promise<void>): Promise<void> {
  const name = `semi_migrate_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
  const admin = postgres(URL_!, { max: 1, prepare: false });
  const url = new URL(URL_!);
  url.pathname = `/${name}`;
  const clients: Db[] = [];
  const open = () => {
    const c = postgres(url.toString(), { max: 1, prepare: false });
    clients.push(c);
    return c;
  };
  try {
    await admin.unsafe(`create database ${name}`);
    const sql = open();
    // Supabase provides the storage schema; plain Postgres doesn't.
    await sql.unsafe("create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[])");
    await fn(sql, open);
  } finally {
    await Promise.all(clients.map((c) => c.end()));
    await admin.unsafe(`drop database if exists ${name} with (force)`);
    await admin.end();
  }
}

async function folder(files: Record<string, string>): Promise<string> {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "semi-mig-"));
  for (const [name, body] of Object.entries(files)) await fs.writeFile(path.join(d, name), body);
  return d;
}
const src = async (source: string, files: Record<string, string>): Promise<MigrationSource> => ({ source, dir: await folder(files) });
const names = (refs: { source: string; name: string }[]) => refs.map((r) => `${r.source}/${r.name}`);
const tables = async (sql: Db) => (await sql`select tablename from pg_tables where schemaname = 'public' order by tablename`).map((r) => r.tablename as string);

test("the real core migrations apply to a new database, and a second run does nothing", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const sources = [{ source: "core", dir: CORE_DIR }];
    const first = await migrate(sql, sources, {});
    assert.ok(first.applied.length >= 1);
    assert.deepEqual(first.heldBack, []);
    assert.ok((await tables(sql)).includes("site_setting"));
    assert.equal((await readTracking(sql)).rows.length, first.applied.length);
    const again = await migrate(sql, sources, {});
    assert.deepEqual(again.applied, []);
    assert.deepEqual(again.pending, []);
    assert.equal(again.tracked, true);
  });
});

test("the tracking table can't be read with the public key", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    await migrate(sql, [await src("core", { "0001_a.sql": "create table a (id int);" })], {});
    const [row] = await sql`select relrowsecurity as rls from pg_class where oid = 'public.semipress_migration'::regclass`;
    assert.equal(row.rls, true);
    const policies = await sql`select 1 from pg_policies where tablename = 'semipress_migration'`;
    assert.equal(policies.length, 0);
  });
});

test("a dry run lists what would be applied and writes nothing, not even the tracking table", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const sources = [await src("core", { "0001_a.sql": "create table a (id int);" })];
    const r = await migrate(sql, sources, { dryRun: true });
    assert.deepEqual(names(r.pending), ["core/0001_a"]);
    assert.deepEqual(r.applied, []);
    assert.equal((await readTracking(sql)).exists, false);
    assert.deepEqual(await tables(sql), []);
  });
});

test("a failing migration is rolled back, the run stops and earlier ones stay applied", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const sources = [
      await src("core", {
        "0001_ok.sql": "create table a (id int);",
        "0002_bad.sql": "create table b (id int);\nselect * from does_not_exist;",
        "0003_never.sql": "create table c (id int);",
      }),
    ];
    await assert.rejects(migrate(sql, sources, {}), (e: Error & { code?: string }) => /core\/0002_bad/.test(e.message) && /does_not_exist/.test(e.message) && typeof e.code === "string");
    assert.deepEqual(await tables(sql), ["a", "semipress_migration"]);
    assert.deepEqual(names((await readTracking(sql)).rows), ["core/0001_ok"]);
  });
});

test("extension migrations run after core, in the order given", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const sources = [
      await src("core", { "0001_core.sql": "create table t_core (id int primary key);" }),
      await src("b", { "0001_b.sql": "create table t_b (id int primary key references t_core (id));" }),
      await src("a", { "0001_a.sql": "create table t_a (id int primary key references t_b (id));" }),
    ];
    const r = await migrate(sql, sources, {});
    assert.deepEqual(names(r.applied), ["core/0001_core", "b/0001_b", "a/0001_a"]);
  });
});

test("baseline marks the core migrations without running them", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const core = await src("core", { "0001_a.sql": "create table site_setting (id int);", "0002_b.sql": "create table other (id int);" });
    await sql.unsafe("create table site_setting (id int)"); // set up by hand, as before this command existed
    const preview = await baseline(sql, [core], { dryRun: true });
    assert.deepEqual(names(preview.applied), ["core/0001_a", "core/0002_b"]);
    assert.equal((await readTracking(sql)).exists, false);
    const r = await baseline(sql, [core], {});
    assert.equal(r.mode, "baseline");
    assert.deepEqual(names(r.applied), ["core/0001_a", "core/0002_b"]);
    assert.deepEqual(await tables(sql), ["semipress_migration", "site_setting"]); // 0002's table was not created
    assert.deepEqual((await migrate(sql, [core], {})).applied, []);
  });
});

test("baseline --through marks only the earlier migrations, and migrate applies the rest", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const core = await src("core", { "0001_a.sql": "create table site_setting (id int);", "0002_b.sql": "create table other (id int);" });
    await sql.unsafe("create table site_setting (id int)");
    const r = await baseline(sql, [core], { through: 1 });
    assert.deepEqual(names(r.applied), ["core/0001_a"]);
    const next = await migrate(sql, [core], {});
    assert.deepEqual(names(next.applied), ["core/0002_b"]);
    assert.ok((await tables(sql)).includes("other"));
  });
});

test("baseline refuses a database that looks new and one that is already tracked", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const core = await src("core", { "0001_a.sql": "create table site_setting (id int);" });
    await assert.rejects(baseline(sql, [core], {}), (e: Error) => e instanceof ConfigError && /looks new/.test(e.message));
    await migrate(sql, [core], {});
    await assert.rejects(baseline(sql, [core], {}), (e: Error) => e instanceof ConfigError && /already tracked/.test(e.message));
  });
});

test("migrate on a database set up by hand stops and points to --baseline", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const core = await src("core", { "0001_a.sql": "create table site_setting (id int);" });
    await sql.unsafe("create table site_setting (id int)");
    for (const dryRun of [false, true]) {
      await assert.rejects(migrate(sql, [core], { dryRun }), (e: Error) => e instanceof ConfigError && /isn't tracked yet/.test(e.message) && /--baseline/.test(e.message));
    }
  });
});

test("a changed file, a missing file and an out-of-order file each warn", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const dir = await folder({ "0002_b.sql": "create table b (id int);", "0003_c.sql": "create table c (id int);" });
    const core = [{ source: "core", dir }];
    await migrate(sql, core, {});
    await fs.writeFile(path.join(dir, "0002_b.sql"), "create table b (id int); -- edited");
    await fs.rm(path.join(dir, "0003_c.sql"));
    await fs.writeFile(path.join(dir, "0001_a.sql"), "create table a (id int);");
    const r = await migrate(sql, core, {});
    assert.deepEqual(names(r.applied), ["core/0001_a"]);
    assert.ok(r.warnings.some((w) => /core\/0002_b was changed/.test(w)));
    assert.ok(r.warnings.some((w) => /core\/0003_c is recorded as applied, but its file wasn't found/.test(w)));
    assert.ok(r.warnings.some((w) => /core\/0001_a is numbered lower than core\/0003_c/.test(w)));
  });
});

test("contract migrations: applied on a new database, held back on one in use, applied by --contract", { skip: !RUN }, async () => {
  await withDatabase(async (fresh) => {
    const all = await src("core", { "0001_a.sql": "create table a (id int, old int);", "0002_drop.sql": "-- semipress: contract\nalter table a drop column old;", "0003_c.sql": "create table c (id int);" });
    const r = await migrate(fresh, [all], {});
    assert.deepEqual(names(r.applied), ["core/0001_a", "core/0002_drop", "core/0003_c"]);
    assert.deepEqual(r.heldBack, []);
  });
  await withDatabase(async (sql) => {
    const dir = await folder({ "0001_a.sql": "create table a (id int, old int);" });
    await migrate(sql, [{ source: "core", dir }], {}); // now in use
    await fs.writeFile(path.join(dir, "0002_drop.sql"), "-- semipress: contract\nalter table a drop column old;");
    await fs.writeFile(path.join(dir, "0003_c.sql"), "create table c (id int);");
    const core = [{ source: "core", dir }];
    const held = await migrate(sql, core, {});
    assert.deepEqual(held.applied, []);
    assert.deepEqual(names(held.heldBack), ["core/0002_drop", "core/0003_c"]);
    const preview = await migrate(sql, core, { contract: true, dryRun: true });
    assert.deepEqual(names(preview.pending), ["core/0002_drop", "core/0003_c"]);
    const gate = await checkMigrations(sql, core);
    assert.deepEqual(gate.pending, []); // held back is not "behind"
    const done = await migrate(sql, core, { contract: true });
    assert.deepEqual(names(done.applied), ["core/0002_drop", "core/0003_c"]);
    const cols = await sql`select column_name from information_schema.columns where table_name = 'a' order by 1`;
    assert.deepEqual(cols.map((c) => c.column_name), ["id"]);
  });
});

test("checkMigrations: untracked, behind and current", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const dir = await folder({ "0001_a.sql": "create table a (id int);" });
    const core = [{ source: "core", dir }];
    assert.deepEqual(await checkMigrations(sql, core), { tracked: false, pending: [], warnings: [] });
    await migrate(sql, core, {});
    assert.deepEqual((await checkMigrations(sql, core)).pending, []);
    await fs.writeFile(path.join(dir, "0002_b.sql"), "create table b (id int);");
    const behind = await checkMigrations(sql, core);
    assert.equal(behind.tracked, true);
    assert.deepEqual(names(behind.pending), ["core/0002_b"]);
  });
});

test("two runs at the same time apply each migration once", { skip: !RUN }, async () => {
  await withDatabase(async (sql, open) => {
    const core = [await src("core", { "0001_a.sql": "create table a (id int);", "0002_b.sql": "create table b (id int);" })];
    const [x, y] = await Promise.all([migrate(sql, core, {}), migrate(open(), core, {})]);
    assert.equal(x.applied.length + y.applied.length, 2);
    assert.deepEqual(await tables(sql), ["a", "b", "semipress_migration"]);
  });
});

test("applyMigration records one file the way migrate does", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const dir = await folder({ "0001_a.sql": "create table a (id int);" });
    const [file] = await readMigrationDir(dir, "hello");
    assert.equal(await applyMigration(sql, file), "applied");
    assert.equal(await applyMigration(sql, file), "skipped");
    assert.deepEqual(names((await readTracking(sql)).rows), ["hello/0001_a"]);
    assert.equal((await discoverMigrations([{ source: "hello", dir }])).length, 1);
  });
});
