import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closeSql } from "../src/db.ts";
import { ConfigError } from "../src/errors.ts";
import { publishContent } from "../src/publish.ts";
import { migrate } from "../src/migrate/run.ts";
import { RUN, withDatabase } from "./database-helper.ts";

// The publish check: is the database at the schema this version expects?
const CORE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations");
const CORE = [{ source: "core", dir: CORE_DIR }];

async function content(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-migrate-publish-"));
  await fs.mkdir(path.join(dir, "posts", "hello"), { recursive: true });
  await fs.writeFile(path.join(dir, "site.yml"), "site_title: T\nhero:\n  headline: H\n");
  await fs.writeFile(path.join(dir, "posts", "hello", "post.md"), "---\ntitle: Hello\nslug: hello\nstatus: draft\n---\n\nBody.\n");
  return dir;
}

// publishContent opens the CLI's own connection from SUPABASE_DB_URL, so point it at the test database.
async function publishAgainst(url: string) {
  const before = process.env.SUPABASE_DB_URL;
  process.env.SUPABASE_DB_URL = url;
  await closeSql();
  try {
    return await publishContent(await content(), { dryRun: true });
  } finally {
    await closeSql();
    process.env.SUPABASE_DB_URL = before;
  }
}

test("a database that was never set up says so", { skip: !RUN }, async () => {
  await withDatabase(async (_sql, _open, url) => {
    await assert.rejects(publishAgainst(url), (e: Error) => e instanceof ConfigError && /no Semipress tables yet/.test(e.message) && /npm run semi -- migrate/.test(e.message));
  });
});

test("a database set up by hand still publishes, with a hint to baseline it", { skip: !RUN }, async () => {
  await withDatabase(async (sql, _open, url) => {
    await sql.unsafe(await fs.readFile(path.join(CORE_DIR, "0001_initial_schema.sql"), "utf8"));
    const result = await publishAgainst(url);
    assert.equal(result.posts.length, 1);
    assert.ok(result.warnings.some((w) => /isn't tracked by `semi migrate` yet/.test(w.message) && /--baseline/.test(w.message)));
  });
});

test("a tracked database that is behind stops with the pending migrations named", { skip: !RUN }, async () => {
  await withDatabase(async (sql, _open, url) => {
    await migrate(sql, CORE, {});
    // As if a newer version added a migration: the database is tracked (some row exists) but lacks core's.
    await sql`delete from semipress_migration`;
    await sql`insert into semipress_migration (source, name, checksum) values ('other', '0001_x', 'x')`;
    await assert.rejects(publishAgainst(url), (e: Error) => {
      assert.ok(e instanceof ConfigError);
      assert.match(e.message, /behind this version of Semipress: \d+ migrations? pending \(core\/0001_initial_schema/);
      assert.match(e.message, /Run `npm run semi -- migrate`, then publish again\./);
      return true;
    });
  });
});

test("a tracked, current database publishes with no hint", { skip: !RUN }, async () => {
  await withDatabase(async (sql, _open, url) => {
    await migrate(sql, CORE, {});
    const result = await publishAgainst(url);
    assert.equal(result.posts.length, 1);
    assert.deepEqual(result.warnings, []);
  });
});
