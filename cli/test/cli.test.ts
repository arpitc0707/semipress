// cli/test/cli.test.ts
// Exercises the actual CLI entrypoint as a subprocess, since its behavior
// (exit codes, stdout/stderr shape, --help text) is the real agent-facing
// contract, not just the internal sync functions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const cliDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const entry = path.join(cliDir, "src", "index.ts");

const RUN_DB_TESTS = Boolean(process.env.SUPABASE_DB_URL);

async function runCli(args: string[]) {
  try {
    const { stdout, stderr } = await run("node", ["--import", "tsx", entry, ...args], { cwd: cliDir });
    return { stdout, stderr, exitCode: 0 };
  } catch (err) {
    const e = err as { stdout: string; stderr: string; code: number };
    return { stdout: e.stdout, stderr: e.stderr, exitCode: e.code };
  }
}

test("shows help and exits 0 when run with no command", async () => {
  const { stdout, exitCode } = await runCli([]);
  assert.equal(exitCode, 0);
  assert.match(stdout, /Usage/);
  assert.match(stdout, /publish/);
  assert.match(stdout, /schema/);
});

test("shows help and exits 0 for --help", async () => {
  const { stdout, exitCode } = await runCli(["--help"]);
  assert.equal(exitCode, 0);
  assert.match(stdout, /Usage/);
});

test("top-level help lists the studio command", async () => {
  const { stdout } = await runCli(["--help"]);
  assert.match(stdout, /studio/);
});

test("studio --help exits 0 and shows an example", async () => {
  const { stdout, exitCode } = await runCli(["studio", "--help"]);
  assert.equal(exitCode, 0);
  assert.match(stdout, /semi studio --content-dir/);
});

test("exits with code 2 for an unknown command", async () => {
  const { exitCode } = await runCli(["bogus"]);
  assert.equal(exitCode, 2);
});

test("reports an unknown command as JSON when --json is passed", async () => {
  const { stdout, exitCode } = await runCli(["bogus", "--json"]);
  assert.equal(exitCode, 2);
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.error.type, "usage");
});

test("exits with code 2 when publish is missing --content-dir", async () => {
  const { exitCode } = await runCli(["publish"]);
  assert.equal(exitCode, 2);
});

test("publish --help includes an example and the exit code legend", async () => {
  const { stdout, exitCode } = await runCli(["publish", "--help"]);
  assert.equal(exitCode, 0);
  assert.match(stdout, /--content-dir/);
  assert.match(stdout, /Example/);
  assert.match(stdout, /Exit codes/);
});

test("schema --json prints a parseable schema", async () => {
  const { stdout, exitCode } = await runCli(["schema", "--json"]);
  assert.equal(exitCode, 0);
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.command, "schema");
  assert.ok(parsed.schema.reservedSlugs.includes("api"));
});

test("schema without --json prints human-readable text", async () => {
  const { stdout, exitCode } = await runCli(["schema"]);
  assert.equal(exitCode, 0);
  assert.match(stdout, /Reserved slugs/);
});

test(
  "publish --dry-run --json reports what would change without writing, against a real content dir",
  { skip: !RUN_DB_TESTS },
  async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-cli-test-"));
    const postDir = path.join(dir, "posts", "agent-cli-test-post");
    await fs.mkdir(postDir, { recursive: true });
    await fs.writeFile(
      path.join(postDir, "post.md"),
      ["---", "title: CLI Test Post", "slug: agent-cli-test-post", "status: draft", "---", "", "Body.", ""].join("\n"),
    );

    const { stdout, exitCode } = await runCli(["publish", "--content-dir", dir, "--dry-run", "--json"]);
    assert.equal(exitCode, 0);
    const parsed = JSON.parse(stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.dryRun, true);
    assert.equal(parsed.posts[0].slug, "agent-cli-test-post");
    assert.equal(parsed.posts[0].action, "would-sync");
    assert.equal(parsed.summary.wouldSync, 1);
  },
);

test("init creates a folder, then refuses to run on it again (exit 3)", async () => {
  const dir = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "semi-cli-init-")), "pub");
  const args = ["init", "--content-dir", dir, "--name", "Test Pub", "--byline", "Sam", "--json"];
  const first = await runCli(args);
  assert.equal(first.exitCode, 0);
  assert.equal(JSON.parse(first.stdout).ok, true);
  const second = await runCli(args);
  assert.equal(second.exitCode, 3);
  assert.equal(JSON.parse(second.stdout).ok, false);
  const missing = await runCli(["init", "--content-dir", dir]);
  assert.equal(missing.exitCode, 2);
});

test("import --help shows an example, and import needs a link and a folder (exit 2)", async () => {
  const help = await runCli(["import", "--help"]);
  assert.equal(help.exitCode, 0);
  assert.match(help.stdout, /semi import <url> --content-dir/);
  assert.equal((await runCli(["import"])).exitCode, 2);
  assert.equal((await runCli(["import", "https://example.com/p/x"])).exitCode, 2);
});

test("import reports an unreachable page as a network error (exit 5)", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-cli-import-"));
  const r = await runCli(["import", "http://127.0.0.1:9/p/x", "--content-dir", dir, "--json"]);
  assert.equal(r.exitCode, 5);
  assert.equal(JSON.parse(r.stdout).error.type, "network");
  assert.deepEqual(await fs.readdir(dir), []);
});
