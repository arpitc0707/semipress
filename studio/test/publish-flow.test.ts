import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PublishResult } from "@semipress/cli/lib";
import { commitMessage, createPublishFlow, fingerprintContent, PartialPublishError, syncedItems, type Publisher } from "../lib/publish-flow.ts";
import { git } from "../lib/git.ts";
import { StudioError } from "../lib/errors.ts";

async function contentRepo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-flow-"));
  await fs.mkdir(path.join(dir, "posts", "hello"), { recursive: true });
  await fs.writeFile(path.join(dir, "posts", "hello", "post.md"), "---\ntitle: Hello\nslug: hello\n---\n");
  await git(dir, ["init", "-q", "-b", "main"]);
  await git(dir, ["config", "user.name", "Test"]);
  await git(dir, ["config", "user.email", "test@example.com"]);
  await git(dir, ["config", "commit.gpgsign", "false"]);
  await git(dir, ["add", "."]);
  await git(dir, ["-c", "commit.gpgsign=false", "commit", "-q", "--no-verify", "-m", "init"]);
  return dir;
}

const result = (action: "would-sync" | "synced"): PublishResult => ({
  series: [],
  site: [],
  posts: [{ slug: "hello", action, sources: ["posts/hello/post.md"] }],
  pages: [],
  extensions: [],
  warnings: [],
  summary: { synced: action === "synced" ? 1 : 0, unchanged: 0, wouldSync: action === "would-sync" ? 1 : 0, removed: 0, wouldRemove: 0 },
});

const fake: Publisher = async (_dir, { dryRun }) => result(dryRun ? "would-sync" : "synced");

test("helpers pick synced items and name them in the message", () => {
  assert.deepEqual(syncedItems(result("synced")).map((i) => i.slug), ["hello"]);
  assert.equal(commitMessage(syncedItems(result("synced"))), "Publish: hello");
});

test("fingerprint changes when a content file changes, not when .git does", async () => {
  const dir = await contentRepo();
  const before = await fingerprintContent(dir);
  await fs.writeFile(path.join(dir, ".git", "scratch"), "x");
  assert.equal(await fingerprintContent(dir), before);
  await fs.appendFile(path.join(dir, "posts", "hello", "post.md"), "More.\n");
  assert.notEqual(await fingerprintContent(dir), before);
});

test("dry run, publish, then commit only the published sources", async () => {
  const dir = await contentRepo();
  await fs.appendFile(path.join(dir, "posts", "hello", "post.md"), "Edited.\n");
  await fs.writeFile(path.join(dir, "unrelated.md"), "leave me\n");
  const flow = createPublishFlow(dir, fake);
  const { result: dry, fingerprint } = await flow.dryRun();
  assert.equal(dry.summary.wouldSync, 1);
  const outcome = await flow.publish(fingerprint);
  assert.ok(!("stale" in outcome));
  assert.equal(outcome.commit.status, "committed");
  const { stdout } = await git(dir, ["log", "-1", "--name-only", "--format=%s"]);
  assert.equal(stdout.trim(), "Publish: hello\n\nposts/hello/post.md");
  const { stdout: untracked } = await git(dir, ["status", "--porcelain"]);
  assert.equal(untracked.trim(), "?? unrelated.md");
});

test("a change after the dry run returns a fresh dry run instead of publishing", async () => {
  const dir = await contentRepo();
  let realPublishes = 0;
  const counting: Publisher = async (d, opts) => {
    if (!opts.dryRun) realPublishes++;
    return fake(d, opts);
  };
  const flow = createPublishFlow(dir, counting);
  const { fingerprint } = await flow.dryRun();
  await fs.appendFile(path.join(dir, "posts", "hello", "post.md"), "Late edit.\n");
  const outcome = await flow.publish(fingerprint);
  assert.ok("stale" in outcome && outcome.stale);
  assert.equal(realPublishes, 0);
});

test("a folder outside Git publishes without committing", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-flow-nogit-"));
  const flow = createPublishFlow(dir, fake);
  const { fingerprint } = await flow.dryRun();
  const outcome = await flow.publish(fingerprint);
  assert.ok(!("stale" in outcome));
  assert.equal(outcome.commit.status, "not-a-repo");
});

test("only one publish runs at a time", async () => {
  const dir = await contentRepo();
  let release!: () => void;
  const slow: Publisher = (d, opts) => new Promise((resolve) => (release = () => resolve(fake(d, opts))));
  const flow = createPublishFlow(dir, slow);
  const first = flow.dryRun();
  await assert.rejects(createPublishFlow(dir, fake).dryRun(), (e: StudioError) => e.status === 409);
  release();
  await first;
});

test("fingerprint skips .git, node_modules and drafts only at the top level", async () => {
  const dir = await contentRepo();
  await fs.mkdir(path.join(dir, "posts", "drafts"), { recursive: true });
  await fs.mkdir(path.join(dir, "assets", "node_modules"), { recursive: true });
  await fs.writeFile(path.join(dir, "posts", "drafts", "x.md"), "one");
  await fs.writeFile(path.join(dir, "assets", "node_modules", "y.png"), "one");
  const before = await fingerprintContent(dir);
  await fs.writeFile(path.join(dir, "posts", "drafts", "x.md"), "two!");
  const mid = await fingerprintContent(dir);
  assert.notEqual(mid, before);
  await fs.writeFile(path.join(dir, "assets", "node_modules", "y.png"), "two!");
  assert.notEqual(await fingerprintContent(dir), mid);
  // Top-level drafts still ignored.
  await fs.mkdir(path.join(dir, "drafts"), { recursive: true });
  const withoutDraft = await fingerprintContent(dir);
  await fs.writeFile(path.join(dir, "drafts", "z.md"), "z");
  assert.equal(await fingerprintContent(dir), withoutDraft);
});

test("a publisher that throws during the real publish rejects and releases the lock", async () => {
  const dir = await contentRepo();
  const boom: Publisher = async (d, opts) => {
    if (!opts.dryRun) throw new Error("boom");
    return fake(d, opts);
  };
  const flow = createPublishFlow(dir, boom);
  const { fingerprint } = await flow.dryRun();
  await assert.rejects(flow.publish(fingerprint), /boom/);
  const again = await flow.dryRun();
  assert.equal(again.result.summary.wouldSync, 1);
});

test("a commit failure becomes status failed while the result still returns", async () => {
  const dir = await contentRepo();
  const hook = path.join(dir, ".git", "hooks", "pre-commit");
  await fs.mkdir(path.dirname(hook), { recursive: true });
  await fs.writeFile(hook, "#!/bin/sh\necho nope >&2\nexit 1\n");
  await fs.chmod(hook, 0o755);
  await fs.appendFile(path.join(dir, "posts", "hello", "post.md"), "Edited.\n");
  const flow = createPublishFlow(dir, fake);
  const { fingerprint } = await flow.dryRun();
  const outcome = await flow.publish(fingerprint);
  assert.ok(!("stale" in outcome));
  assert.equal(outcome.commit.status, "failed");
  assert.equal(outcome.result.summary.synced, 1);
});

test("a publish that throws after syncing an item commits that item's sources and reports it", async () => {
  const dir = await contentRepo();
  await fs.appendFile(path.join(dir, "posts", "hello", "post.md"), "Edited.\n");
  const partial: Publisher = async (d, opts) => {
    if (opts.dryRun) return fake(d, opts);
    opts.onItem?.("post", { slug: "hello", action: "synced", sources: ["posts/hello/post.md"] });
    opts.onItem?.("post", { slug: "other", action: "unchanged", sources: ["posts/other/post.md"] });
    throw new Error("second post failed");
  };
  const flow = createPublishFlow(dir, partial);
  const { fingerprint } = await flow.dryRun();
  await assert.rejects(flow.publish(fingerprint), (e: unknown) => {
    assert.ok(e instanceof PartialPublishError);
    assert.match(e.message, /second post failed/);
    assert.equal(e.commit.status, "committed");
    return true;
  });
  const { stdout } = await git(dir, ["log", "-1", "--name-only", "--format=%s"]);
  assert.equal(stdout.trim(), "Publish: hello\n\nposts/hello/post.md");
  // The lock was released.
  assert.equal((await flow.dryRun()).result.summary.wouldSync, 1);
});

test("a publish that throws before syncing anything rethrows the original error untouched", async () => {
  const dir = await contentRepo();
  const boom: Publisher = async (d, opts) => {
    if (!opts.dryRun) throw new Error("early");
    return fake(d, opts);
  };
  const flow = createPublishFlow(dir, boom);
  const { fingerprint } = await flow.dryRun();
  await assert.rejects(flow.publish(fingerprint), (e: unknown) => !(e instanceof PartialPublishError) && (e as Error).message === "early");
});
