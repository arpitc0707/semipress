// cli/test/sync-post.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { syncPost } from "../src/sync/sync-post.ts";
import { getSql } from "../src/db.ts";
import { ValidationError } from "../src/errors.ts";

const RUN_DB_TESTS = Boolean(process.env.SUPABASE_DB_URL);

after(async () => {
  if (RUN_DB_TESTS) await getSql().end();
});

test("syncs a new post, reports unchanged on a second run", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-test-"));
  const postDir = path.join(dir, "posts", "agent-test-post");
  await fs.mkdir(postDir, { recursive: true });
  // Diagrams live in the master diagrams/ folder at the content root, never
  // under the post's own folder — a diagram's source_path is relative to
  // contentDir, not to postDir.
  await fs.mkdir(path.join(dir, "diagrams", "test-topic"), { recursive: true });
  const postFile = path.join(postDir, "post.md");
  await fs.writeFile(
    postFile,
    [
      "---",
      "title: Agent Test Post",
      "slug: agent-test-post",
      "status: published",
      "answers:",
      "  - First answer",
      "---",
      "",
      "## Heading",
      "",
      "A paragraph.",
      "",
    ].join("\n"),
  );

  const result = await syncPost(postFile, dir);
  assert.equal(result.action, "synced");
  assert.equal(result.slug, "agent-test-post");

  const sql = getSql();
  const [post] = await sql`select * from post where slug = ${"agent-test-post"}`;
  assert.equal(post.title, "Agent Test Post");
  assert.equal(post.status, "published");
  assert.ok(post.published_at);
  assert.match(post.body_html, /<h2 id="heading">Heading<\/h2>/);
  // jsonb columns must round-trip as real arrays, not a JSON string scalar.
  assert.deepEqual(post.answers, ["First answer"]);
  assert.deepEqual(post.faq, []);

  const second = await syncPost(postFile, dir);
  assert.equal(second.action, "unchanged");

  await sql`delete from post where slug = ${"agent-test-post"}`;
});

test("rejects a reserved slug with a ValidationError", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-test-"));
  const postDir = path.join(dir, "posts", "bad-slug");
  await fs.mkdir(postDir, { recursive: true });
  const postFile = path.join(postDir, "post.md");
  await fs.writeFile(
    postFile,
    ["---", "title: Bad", "slug: api", "status: draft", "---", "", "Body.", ""].join("\n"),
  );

  await assert.rejects(() => syncPost(postFile, dir), ValidationError);
});

test("rejects an invalid diagram src with a ValidationError", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-test-"));
  const postDir = path.join(dir, "posts", "bad-diagram-src");
  await fs.mkdir(postDir, { recursive: true });
  const postFile = path.join(postDir, "post.md");
  await fs.writeFile(
    postFile,
    [
      "---",
      "title: Bad Diagram",
      "slug: bad-diagram-src",
      "status: draft",
      "---",
      "",
      '::diagram{src="not-a-valid-path.html" alt="X" caption="Y"}',
      "",
    ].join("\n"),
  );

  await assert.rejects(() => syncPost(postFile, dir), ValidationError);
});

test("dry run reports would-sync and writes nothing", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-test-"));
  const postDir = path.join(dir, "posts", "agent-test-dry-run");
  await fs.mkdir(postDir, { recursive: true });
  const postFile = path.join(postDir, "post.md");
  await fs.writeFile(
    postFile,
    ["---", "title: Dry Run Post", "slug: agent-test-dry-run", "status: draft", "---", "", "Body.", ""].join("\n"),
  );

  const result = await syncPost(postFile, dir, { dryRun: true });
  assert.equal(result.action, "would-sync");

  const sql = getSql();
  const rows = await sql`select id from post where slug = ${"agent-test-dry-run"}`;
  assert.equal(rows.length, 0);
});

test("dry run reports unchanged once the post is actually synced", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-test-"));
  const postDir = path.join(dir, "posts", "agent-test-dry-run-unchanged");
  await fs.mkdir(postDir, { recursive: true });
  const postFile = path.join(postDir, "post.md");
  await fs.writeFile(
    postFile,
    [
      "---",
      "title: Dry Run Unchanged",
      "slug: agent-test-dry-run-unchanged",
      "status: draft",
      "---",
      "",
      "Body.",
      "",
    ].join("\n"),
  );

  const sql = getSql();
  await syncPost(postFile, dir);
  const dryRun = await syncPost(postFile, dir, { dryRun: true });
  assert.equal(dryRun.action, "unchanged");

  await sql`delete from post where slug = ${"agent-test-dry-run-unchanged"}`;
});

test("dry run still surfaces an unknown series reference instead of hiding it", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-test-"));
  const postDir = path.join(dir, "posts", "agent-test-unknown-series");
  await fs.mkdir(postDir, { recursive: true });
  const postFile = path.join(postDir, "post.md");
  await fs.writeFile(
    postFile,
    [
      "---",
      "title: Unknown Series",
      "slug: agent-test-unknown-series",
      "status: draft",
      "series: does-not-exist-xyz",
      "---",
      "",
      "Body.",
      "",
    ].join("\n"),
  );

  await assert.rejects(() => syncPost(postFile, dir, { dryRun: true }), ValidationError);
});

for (const [label, front] of [
  ["series without series_order", "series: some-series"],
  ["series_order without series", "series_order: 2"],
] as const) {
  test(`rejects ${label}, naming the file, before touching the database`, async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-test-"));
    const postDir = path.join(dir, "posts", "paired");
    await fs.mkdir(postDir, { recursive: true });
    const postFile = path.join(postDir, "post.md");
    await fs.writeFile(postFile, `---\ntitle: Paired\nslug: paired\n${front}\n---\n\nBody.\n`);
    await assert.rejects(
      () => syncPost(postFile, dir, { dryRun: true }),
      (err: unknown) => err instanceof ValidationError && err.message.includes("series_order") && err.message.includes(postFile),
    );
  });
}

test("publish_at overrides the shown date; clearing it brings back the first-publish time", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-test-"));
  const postDir = path.join(dir, "posts", "dated-post");
  await fs.mkdir(postDir, { recursive: true });
  const postFile = path.join(postDir, "post.md");
  const write = (lines: string[]) =>
    fs.writeFile(postFile, ["---", "title: Dated", "slug: dated-post", ...lines, "---", "", "Body.", ""].join("\n"));
  const sql = getSql();
  const row = async () => (await sql`select published_at, first_published_at from post where slug = 'dated-post'`)[0];
  try {
    // A draft has no dates, even with publish_at set.
    await write(["status: draft", "publish_at: 2024-05-01"]);
    await syncPost(postFile, dir);
    assert.deepEqual(await row(), { published_at: null, first_published_at: null });

    // Publishing records the real moment and shows publish_at.
    await write(["status: published", "publish_at: 2024-05-01"]);
    await syncPost(postFile, dir);
    const published = await row();
    assert.ok(Date.now() - published.first_published_at.getTime() < 60_000);
    assert.equal(published.published_at.toISOString(), "2024-05-01T00:00:00.000Z");

    // Changing it moves the shown date; the first-publish time stays.
    await write(["status: published", 'publish_at: "2024-06-02T09:30:00Z"']);
    await syncPost(postFile, dir);
    const moved = await row();
    assert.equal(moved.published_at.toISOString(), "2024-06-02T09:30:00.000Z");
    assert.equal(moved.first_published_at.getTime(), published.first_published_at.getTime());

    // Clearing it shows the first-publish time again.
    await write(["status: published"]);
    await syncPost(postFile, dir);
    const cleared = await row();
    assert.equal(cleared.published_at.getTime(), published.first_published_at.getTime());

    // A bad date is rejected, even on a dry run.
    await write(["status: published", "publish_at: next tuesday"]);
    await assert.rejects(() => syncPost(postFile, dir, { dryRun: true }), /Invalid "publish_at".*isn't a date/);
  } finally {
    await sql`delete from post where slug = 'dated-post'`;
  }
});
