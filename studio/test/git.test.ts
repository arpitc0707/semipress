import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { commitFiles, getStatus, git, push } from "../lib/git.ts";

async function repo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-git-"));
  await git(dir, ["init", "-q", "-b", "main"]);
  await git(dir, ["config", "user.name", "Test"]);
  await git(dir, ["config", "user.email", "test@example.com"]);
  await fs.writeFile(path.join(dir, "a.md"), "a\n");
  await git(dir, ["add", "."]);
  await git(dir, ["commit", "-q", "-m", "init"]);
  return dir;
}

test("a folder outside Git reports repo: false", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-nogit-"));
  assert.deepEqual(await getStatus(dir), { repo: false });
});

test("counts changed files; no upstream means unpushed is null", async () => {
  const dir = await repo();
  await fs.writeFile(path.join(dir, "a.md"), "changed\n");
  await fs.writeFile(path.join(dir, "b.md"), "new\n");
  const status = await getStatus(dir);
  assert.deepEqual(status, { repo: true, changedFiles: 2, unpushed: null, branch: "main" });
});

test("commits only the listed files and leaves other staged work staged", async () => {
  const dir = await repo();
  await fs.mkdir(path.join(dir, "posts", "x"), { recursive: true });
  await fs.writeFile(path.join(dir, "posts", "x", "post.md"), "post\n");
  await fs.writeFile(path.join(dir, "other.md"), "other\n");
  await git(dir, ["add", "other.md"]);
  const result = await commitFiles(dir, ["posts/x/post.md"], "Publish: x");
  assert.equal(result.committed, true);
  const { stdout: files } = await git(dir, ["show", "--name-only", "--format=", "HEAD"]);
  assert.equal(files.trim(), "posts/x/post.md");
  const { stdout: staged } = await git(dir, ["diff", "--cached", "--name-only"]);
  assert.equal(staged.trim(), "other.md");
  assert.deepEqual(await commitFiles(dir, ["posts/x/post.md"], "Publish: x"), { committed: false });
});

test("push works, and a remote that moved ahead gives a clear message", async () => {
  const remote = await fs.mkdtemp(path.join(os.tmpdir(), "studio-remote-"));
  await git(remote, ["init", "-q", "--bare", "-b", "main"]);
  const dir = await repo();
  await git(dir, ["remote", "add", "origin", remote]);
  await git(dir, ["push", "-q", "-u", "origin", "main"]);
  await fs.writeFile(path.join(dir, "a.md"), "local\n");
  await git(dir, ["commit", "-q", "-am", "local"]);
  assert.equal((await getStatus(dir) as { unpushed: number }).unpushed, 1);
  await push(dir);
  assert.equal((await getStatus(dir) as { unpushed: number }).unpushed, 0);

  const other = await fs.mkdtemp(path.join(os.tmpdir(), "studio-clone-"));
  await git(other, ["clone", "-q", remote, "."]);
  await git(other, ["config", "user.name", "Other"]);
  await git(other, ["config", "user.email", "other@example.com"]);
  await fs.writeFile(path.join(other, "c.md"), "c\n");
  await git(other, ["add", "."]);
  await git(other, ["commit", "-q", "-m", "other"]);
  await git(other, ["push", "-q"]);

  await fs.writeFile(path.join(dir, "a.md"), "again\n");
  await git(dir, ["commit", "-q", "-am", "again"]);
  await assert.rejects(push(dir), /pull first/);
});
