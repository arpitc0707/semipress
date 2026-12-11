import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RegisteredExtension } from "@semipress/extension-api";
import helloMeta from "semipress-ext-hello";
import helloCli from "semipress-ext-hello/cli";
import { publishContent } from "../src/publish.ts";
import { closeSql, getSql } from "../src/db.ts";
import { readMigrationDir } from "../src/migrate/files.ts";
import { applyMigration, readTracking } from "../src/migrate/run.ts";
import { ValidationError } from "../src/errors.ts";

// Writes rows: run only against a throwaway local Postgres (see the plan).
const RUN_DB_TESTS = Boolean(process.env.SUPABASE_DB_URL);
const MIGRATION = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "packages", "example-extension", "migrations", "0001_note.sql");

const hello: RegisteredExtension = { id: "hello", package: "semipress-ext-hello", meta: helloMeta, cli: helloCli };
const failing: RegisteredExtension = {
  id: "broken",
  package: "ext-broken",
  meta: { name: "Broken" },
  cli: {
    async sync(ctx) {
      await ctx.sql`insert into ext_hello_note (slug, body, content_hash) values ('from-broken', 'x', 'x')`;
      throw new Error("boom");
    },
  },
};

async function content(extensions: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-ext-publish-"));
  await fs.writeFile(path.join(dir, "site.yml"), `site_title: T\nhero:\n  headline: H\n${extensions}`);
  // One page, so the publish's "empty folder" safety stop doesn't fire when
  // other tests have left rows in the shared database.
  await fs.mkdir(path.join(dir, "pages"));
  await fs.writeFile(path.join(dir, "pages", "ext-publish-page.md"), "---\ntitle: Ext publish page\nslug: ext-publish-page\n---\n\nBody.\n");
  await fs.mkdir(path.join(dir, "hello"));
  await fs.writeFile(path.join(dir, "hello", "first.md"), "First note");
  await fs.writeFile(path.join(dir, "hello", "Not A Note.txt"), "x");
  return dir;
}

before(async () => {
  if (!RUN_DB_TESTS) return;
  const sql = getSql();
  await sql.unsafe("drop table if exists ext_hello_note");
  if ((await readTracking(sql)).exists) {
    // A database set up with `semi migrate`: record the example's migration there too,
    // or the publish check would call the database behind.
    await sql`delete from semipress_migration where source = 'hello'`;
    const [file] = await readMigrationDir(path.dirname(MIGRATION), "hello");
    await applyMigration(sql, file);
  } else {
    await sql.unsafe(await fs.readFile(MIGRATION, "utf8"));
  }
  await sql`delete from extension_setting`;
});
after(closeSql);

test("a dry run lists settings and notes and writes nothing", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await content("extensions:\n  hello:\n    settings:\n      greeting: Hi\n");
  const result = await publishContent(dir, { dryRun: true, installed: [hello] });
  assert.deepEqual(result.extensions.map((i) => [i.slug, i.action]), [["hello/settings", "would-sync"], ["hello/first", "would-sync"]]);
  assert.deepEqual(result.extensions[1].sources, ["hello/first.md"]);
  // A database set up by hand also gets the hint to run `semi migrate --baseline`.
  const warnings = result.warnings.filter((w) => !/isn't tracked by `semi migrate`/.test(w.message));
  assert.deepEqual(warnings, [{ message: "Skipped Not A Note.txt: notes are <slug>.md files at the top of the folder.", source: "hello/Not A Note.txt" }]);
  const sql = getSql();
  assert.equal((await sql`select count(*)::int as n from ext_hello_note`)[0].n, 0);
  assert.equal((await sql`select count(*)::int as n from extension_setting`)[0].n, 0);
});

test("publishing writes settings and notes; publishing again changes nothing", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await content("extensions:\n  hello:\n    settings:\n      greeting: Hi\n");
  const first = await publishContent(dir, { dryRun: false, installed: [hello] });
  assert.deepEqual(first.extensions.map((i) => i.action), ["synced", "synced"]);
  const sql = getSql();
  assert.deepEqual((await sql`select settings from extension_setting where extension_id = 'hello'`)[0].settings, { greeting: "Hi" });
  const again = await publishContent(dir, { dryRun: false, installed: [hello] });
  assert.deepEqual(again.extensions.map((i) => i.action), ["unchanged", "unchanged"]);
});

test("a failing extension sync rolls back its own writes and names the extension", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await content("extensions:\n  broken: {}\n");
  await assert.rejects(publishContent(dir, { dryRun: false, installed: [hello, failing] }), /The extension "broken": boom/);
  const sql = getSql();
  assert.equal((await sql`select count(*)::int as n from ext_hello_note where slug = 'from-broken'`)[0].n, 0);
});

test("an entry for an uninstalled extension stops the publish before anything syncs", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await content("extensions:\n  missing: {}\n");
  await assert.rejects(publishContent(dir, { dryRun: false, installed: [hello] }), (e: Error) => e instanceof ValidationError && /isn't installed/.test(e.message));
});

test("taking an entry out of site.yml removes its settings row", { skip: !RUN_DB_TESTS }, async () => {
  // Earlier tests leave other rows behind; start from exactly hello's.
  const sql = getSql();
  await sql`delete from extension_setting`;
  await publishContent(await content("extensions:\n  hello: {}\n"), { dryRun: false, installed: [hello] });
  const dir = await content("");
  const result = await publishContent(dir, { dryRun: true, installed: [hello] });
  assert.deepEqual(result.extensions.map((i) => [i.slug, i.action]), [["hello/settings", "would-remove"]]);
});

test("with no extensions installed and none enabled, publishing never touches extension_setting", { skip: !RUN_DB_TESTS }, async () => {
  const sql = getSql();
  // Hide the table: any query against it would now fail.
  await sql.unsafe("alter table extension_setting rename to extension_setting_hidden");
  try {
    const dir = await content("");
    const dry = await publishContent(dir, { dryRun: true, installed: [] });
    assert.deepEqual(dry.extensions, []);
    const real = await publishContent(dir, { dryRun: false, installed: [] });
    assert.deepEqual(real.extensions, []);
  } finally {
    await sql.unsafe("alter table extension_setting_hidden rename to extension_setting");
  }
});
