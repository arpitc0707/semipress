// cli/test/sync-page.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { syncPage } from "../src/sync/sync-page.ts";
import { getSql } from "../src/db.ts";
import { ValidationError } from "../src/errors.ts";

const RUN_DB_TESTS = Boolean(process.env.SUPABASE_DB_URL);

after(async () => {
  if (RUN_DB_TESTS) await getSql().end();
});

test("rejects a reserved slug with a ValidationError", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-page-test-"));
  const pageFile = path.join(dir, "api.md");
  await fs.writeFile(pageFile, ["---", "title: Bad", "slug: api", "---", "", "Body.", ""].join("\n"));

  await assert.rejects(() => syncPage(pageFile, path.dirname(path.dirname(pageFile))), ValidationError);
});

test("syncs a page, reports unchanged on a repeat, and would-sync on a dry run after an edit", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-page-test-"));
  const pageFile = path.join(dir, "agent-test-page.md");
  const write = (body: string) =>
    fs.writeFile(pageFile, ["---", "title: Agent Test Page", "slug: agent-test-page", "---", "", body, ""].join("\n"));

  const sql = getSql();
  await write("Version one.");
  const first = await syncPage(pageFile, path.dirname(path.dirname(pageFile)));
  assert.equal(first.action, "synced");

  const second = await syncPage(pageFile, path.dirname(path.dirname(pageFile)));
  assert.equal(second.action, "unchanged");

  await write("Version two.");
  const dryRun = await syncPage(pageFile, path.dirname(path.dirname(pageFile)), { dryRun: true });
  assert.equal(dryRun.action, "would-sync");

  const [row] = await sql`select body_md from page where slug = ${"agent-test-page"}`;
  assert.match(row.body_md, /Version one/);

  await sql`delete from page where slug = ${"agent-test-page"}`;
});
