import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { deletePost } from "../lib/delete.ts";
import { hashText } from "../lib/posts.ts";
import { git } from "../lib/git.ts";
import { StudioError } from "../lib/errors.ts";
import { createPublishFlow, type Publisher } from "../lib/publish-flow.ts";

const DRAFT = "---\ntitle: Old idea\nslug: old-idea\nstatus: draft\n---\n\nBody.\n";

async function content(files: Record<string, string>, { repo = true } = {}): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-delete-"));
  for (const [rel, text] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
    await fs.writeFile(path.join(dir, rel), text);
  }
  if (repo) {
    await git(dir, ["init", "-q", "-b", "main"]);
    await git(dir, ["config", "user.name", "Test"]);
    await git(dir, ["config", "user.email", "test@example.com"]);
    await git(dir, ["add", "."]);
    await git(dir, ["-c", "commit.gpgsign=false", "commit", "-q", "--no-verify", "-m", "init"]);
  }
  return dir;
}

const exists = (p: string) => fs.access(p).then(() => true, () => false);

test("deletes a draft's folder and commits only the deletion", async () => {
  const dir = await content({ "posts/old-idea/post.md": DRAFT, "posts/old-idea/notes.txt": "n\n", "other.md": "o\n" });
  await fs.writeFile(path.join(dir, "other.md"), "edited\n");
  const result = await deletePost(dir, "old-idea", hashText(DRAFT));
  assert.equal(result.commit.status, "committed");
  assert.equal(await exists(path.join(dir, "posts", "old-idea")), false);
  const { stdout } = await git(dir, ["log", "-1", "--name-status", "--format=%s"]);
  assert.equal(stdout.trim(), "Delete post: old-idea\n\nD\tposts/old-idea/notes.txt\nD\tposts/old-idea/post.md");
  const { stdout: status } = await git(dir, ["status", "--porcelain"]);
  assert.equal(status.trim(), "M other.md");
});

test("a draft that was never committed is deleted with nothing to commit", async () => {
  const dir = await content({ "site.yml": "x: 1\n" });
  await fs.mkdir(path.join(dir, "posts", "old-idea"), { recursive: true });
  await fs.writeFile(path.join(dir, "posts", "old-idea", "post.md"), DRAFT);
  const result = await deletePost(dir, "old-idea", hashText(DRAFT));
  assert.equal(result.commit.status, "nothing-to-commit");
  assert.equal(await exists(path.join(dir, "posts", "old-idea")), false);
});

test("outside Git, the folder is deleted and nothing is committed", async () => {
  const dir = await content({ "posts/old-idea/post.md": DRAFT }, { repo: false });
  const result = await deletePost(dir, "old-idea", hashText(DRAFT));
  assert.equal(result.commit.status, "not-a-repo");
  assert.equal(await exists(path.join(dir, "posts", "old-idea")), false);
});

for (const status of ["published", "scheduled"]) {
  // The next publish removes it from the site.
  test(`deletes a ${status} post and commits the deletion`, async () => {
    const raw = DRAFT.replace("status: draft", `status: ${status}`);
    const dir = await content({ "posts/old-idea/post.md": raw });
    const result = await deletePost(dir, "old-idea", hashText(raw));
    assert.equal(result.commit.status, "committed");
    assert.equal(await exists(path.join(dir, "posts", "old-idea")), false);
  });
}

test("refuses when the file changed since the editor loaded it", async () => {
  const dir = await content({ "posts/old-idea/post.md": DRAFT });
  await assert.rejects(deletePost(dir, "old-idea", hashText("something else")), (e: StudioError) => e.status === 409);
  assert.equal(await exists(path.join(dir, "posts", "old-idea", "post.md")), true);
});

test("rejects folder names with path tricks", async () => {
  const dir = await content({ "posts/old-idea/post.md": DRAFT });
  await assert.rejects(deletePost(dir, "../posts", "x"), (e: StudioError) => e.status === 400);
});

test("refuses while a publish is running", async () => {
  const dir = await content({ "posts/old-idea/post.md": DRAFT });
  let release!: () => void;
  const slow: Publisher = () =>
    new Promise((resolve) => (release = () => resolve({ series: [], site: [], extensions: [], posts: [], pages: [], warnings: [], summary: { synced: 0, unchanged: 0, wouldSync: 0, removed: 0, wouldRemove: 0 } })));
  const running = createPublishFlow(dir, slow).dryRun();
  await assert.rejects(deletePost(dir, "old-idea", hashText(DRAFT)), (e: StudioError) => e.status === 409);
  release();
  await running;
  assert.equal(await exists(path.join(dir, "posts", "old-idea", "post.md")), true);
});
