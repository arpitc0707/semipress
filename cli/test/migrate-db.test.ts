import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyMigration, baseline, checkMigrations, describeMigrations, migrate, readTracking } from "../src/migrate/run.ts";
import { discoverMigrations, readMigrationDir, type MigrationSource } from "../src/migrate/files.ts";
import { ConfigError } from "../src/errors.ts";
import { RUN, withDatabase, type Db } from "./database-helper.ts";

const CORE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations");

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
    assert.deepEqual(await checkMigrations(sql, core), { tracked: false, empty: true, pending: [], warnings: [] });
    await sql.unsafe("create table site_setting (id int)");
    assert.deepEqual(await checkMigrations(sql, core), { tracked: false, empty: false, pending: [], warnings: [] });
    await sql.unsafe("drop table site_setting");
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

test("a tracking table with no rows, on a database set up by hand, is still untracked", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const core = await src("core", { "0001_a.sql": "create table site_setting (id int);" });
    await sql.unsafe("create table site_setting (id int)");
    // What a baseline that failed halfway used to leave behind.
    await sql.unsafe("create table public.semipress_migration (source text not null, name text not null, checksum text not null, applied_at timestamptz not null default now(), primary key (source, name))");
    await assert.rejects(migrate(sql, [core], {}), (e: Error) => e instanceof ConfigError && /isn't tracked yet/.test(e.message));
    assert.deepEqual(await checkMigrations(sql, [core]), { tracked: false, empty: false, pending: [], warnings: [] });
    const r = await baseline(sql, [core], {});
    assert.deepEqual(names(r.applied), ["core/0001_a"]);
  });
});

test("baseline --extension marks an extension's migrations that were applied by hand", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const core = await src("core", { "0001_a.sql": "create table site_setting (id int);" });
    const hello = await src("hello", { "0001_note.sql": "create table ext_hello_note (id int);" });
    await assert.rejects(baseline(sql, [core, hello], { extensions: ["hello"] }), /Baseline Semipress's own migrations first/);
    await migrate(sql, [core], {});
    await sql.unsafe("create table ext_hello_note (id int)"); // applied by hand
    assert.deepEqual(names((await checkMigrations(sql, [core, hello])).pending), ["hello/0001_note"]);
    await assert.rejects(baseline(sql, [core, hello], { extensions: ["nope"] }), /isn't installed/);
    await assert.rejects(baseline(sql, [core, hello], { extensions: ["core"] }), /for extensions/);
    const preview = await baseline(sql, [core, hello], { extensions: ["hello"], dryRun: true });
    assert.deepEqual(names(preview.applied), ["hello/0001_note"]);
    assert.deepEqual(names((await checkMigrations(sql, [core, hello])).pending), ["hello/0001_note"]); // dry run wrote nothing
    const r = await baseline(sql, [core, hello], { extensions: ["hello"] });
    assert.deepEqual(names(r.applied), ["hello/0001_note"]);
    assert.deepEqual((await checkMigrations(sql, [core, hello])).pending, []);
    assert.deepEqual((await migrate(sql, [core, hello], {})).applied, []);
    // Marking again finds nothing new.
    assert.deepEqual((await baseline(sql, [core, hello], { extensions: ["hello"] })).applied, []);
  });
});

test("the leftover rows of a removed extension don't warn", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const core = await src("core", { "0001_a.sql": "create table a (id int);" });
    const hello = await src("hello", { "0001_note.sql": "create table n (id int);" });
    await migrate(sql, [core, hello], {});
    const after = await migrate(sql, [core], {}); // the extension was removed
    assert.deepEqual(after.warnings, []);
  });
});

test("describeMigrations: empty, untracked, behind, waiting and current", { skip: !RUN }, async () => {
  await withDatabase(async (sql) => {
    const dir = await folder({ "0001_a.sql": "create table site_setting (id int);" });
    const core = [{ source: "core", dir }];
    assert.deepEqual(await describeMigrations(sql, core), { state: "empty", applied: 0, pending: [], heldBack: [], warnings: [] });
    await sql.unsafe("create table site_setting (id int)");
    assert.equal((await describeMigrations(sql, core)).state, "untracked");
    await baseline(sql, core, {});
    const current = await describeMigrations(sql, core);
    assert.deepEqual([current.state, current.applied, current.pending, current.heldBack], ["current", 1, [], []]);
    await fs.writeFile(path.join(dir, "0002_b.sql"), "create table b (id int);");
    await fs.writeFile(path.join(dir, "0003_drop.sql"), "-- semipress: contract\ndrop table b;");
    const behind = await describeMigrations(sql, core);
    assert.equal(behind.state, "behind");
    assert.deepEqual(names(behind.pending), ["core/0002_b"]);
    assert.deepEqual(names(behind.heldBack), ["core/0003_drop"]);
    await migrate(sql, core, {});
    const waiting = await describeMigrations(sql, core);
    assert.deepEqual([waiting.state, waiting.pending.length, names(waiting.heldBack)], ["current", 0, ["core/0003_drop"]]);
  });
});
