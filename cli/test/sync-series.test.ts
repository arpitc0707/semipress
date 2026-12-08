// cli/test/sync-series.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import yaml from "js-yaml";
import { syncSeries } from "../src/sync/sync-series.ts";
import { getSql } from "../src/db.ts";
import { ValidationError } from "../src/errors.ts";

const RUN_DB_TESTS = Boolean(process.env.SUPABASE_DB_URL);

after(async () => {
  if (RUN_DB_TESTS) await getSql().end();
});

test("syncs a series, reports unchanged on a repeat, and would-sync on a dry run after an edit", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-series-test-"));
  const seriesFile = path.join(dir, "agent-test-series.yml");
  const write = (title: string) =>
    fs.writeFile(seriesFile, yaml.dump({ slug: "agent-test-series", title }));

  const sql = getSql();
  await write("Version One");
  const first = await syncSeries(seriesFile, path.dirname(path.dirname(seriesFile)));
  assert.equal(first.action, "synced");

  const second = await syncSeries(seriesFile, path.dirname(path.dirname(seriesFile)));
  assert.equal(second.action, "unchanged");

  await write("Version Two");
  const dryRun = await syncSeries(seriesFile, path.dirname(path.dirname(seriesFile)), { dryRun: true });
  assert.equal(dryRun.action, "would-sync");

  const [row] = await sql`select title from series where slug = ${"agent-test-series"}`;
  assert.equal(row.title, "Version One");

  await sql`delete from series where slug = ${"agent-test-series"}`;
});

test("rejects a series with an invalid slug or missing title", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-series-test-"));
  const badSlug = path.join(dir, "bad-slug.yml");
  await fs.writeFile(badSlug, yaml.dump({ slug: "Not A Slug", title: "T" }));
  await assert.rejects(() => syncSeries(badSlug, path.dirname(path.dirname(badSlug)), { dryRun: true }), ValidationError);

  const noTitle = path.join(dir, "no-title.yml");
  await fs.writeFile(noTitle, yaml.dump({ slug: "ok-slug" }));
  await assert.rejects(() => syncSeries(noTitle, path.dirname(path.dirname(noTitle)), { dryRun: true }), ValidationError);
});
