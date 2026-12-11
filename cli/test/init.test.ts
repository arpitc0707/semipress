// cli/test/init.test.ts
// `semi init`: creates a new content folder. See docs/specs/2026-12-11-guided-setup-design.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { initContentFolder, parseInitArgs } from "../src/init/init.js";
import { parseSiteYml } from "../src/sync/sync-site.js";
import { parseFrontmatter } from "../src/content/frontmatter.js";
import { UsageError, ValidationError } from "../src/errors.js";

const run = promisify(execFile);
const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), "semi-init-"));

test("creates a content folder whose site.yml passes the same check publish uses", async () => {
  const dir = path.join(await tmp(), "my-pub");
  const result = await initContentFolder({ dir, name: "The Quiet Desk", byline: "Sam Writer", git: false });
  const raw = await fs.readFile(path.join(dir, "site.yml"), "utf8");
  const site = parseSiteYml(raw, "site.yml");
  assert.equal(site.site_title, "The Quiet Desk");
  assert.equal(site.author, "Sam Writer");
  assert.ok(result.files.includes("site.yml"));
  const about = await fs.readFile(path.join(dir, "pages", "about.md"), "utf8");
  assert.equal(parseFrontmatter(about).data.slug, "about");
  await fs.access(path.join(dir, "CLAUDE.md"));
  await fs.access(path.join(dir, "drafts"));
});

test("quotes names that would break YAML", async () => {
  const dir = path.join(await tmp(), "p");
  await initContentFolder({ dir, name: 'Notes: "on" # things', byline: "O'Brien", git: false });
  const site = parseSiteYml(await fs.readFile(path.join(dir, "site.yml"), "utf8"), "site.yml");
  assert.equal(site.site_title, 'Notes: "on" # things');
  assert.equal(site.author, "O'Brien");
});

test("adds a published welcome post only when asked", async () => {
  const a = path.join(await tmp(), "a");
  await initContentFolder({ dir: a, name: "A", byline: "B", git: false });
  await assert.rejects(fs.access(path.join(a, "posts", "welcome", "post.md")));
  const b = path.join(await tmp(), "b");
  await initContentFolder({ dir: b, name: "A", byline: "B", git: false, welcomePost: true });
  const post = parseFrontmatter(await fs.readFile(path.join(b, "posts", "welcome", "post.md"), "utf8"));
  assert.equal(post.data.status, "published");
  assert.equal(post.data.slug, "welcome");
});

test("refuses a folder that already has files, and changes nothing", async () => {
  const dir = await tmp();
  await fs.writeFile(path.join(dir, "notes.txt"), "mine");
  await assert.rejects(initContentFolder({ dir, name: "A", byline: "B", git: false }), ValidationError);
  assert.deepEqual(await fs.readdir(dir), ["notes.txt"]);
});

test("accepts an existing empty folder", async () => {
  const dir = await tmp();
  await initContentFolder({ dir, name: "A", byline: "B", git: false });
  await fs.access(path.join(dir, "site.yml"));
});

test("requires a name and a byline", async () => {
  const dir = path.join(await tmp(), "x");
  await assert.rejects(initContentFolder({ dir, name: "  ", byline: "B", git: false }), UsageError);
  await assert.rejects(initContentFolder({ dir, name: "A", byline: "", git: false }), UsageError);
});

test("starts a Git history with one commit, ignoring OS files", async () => {
  const dir = path.join(await tmp(), "g");
  const result = await initContentFolder({ dir, name: "A", byline: "B", git: true });
  assert.equal(result.git, "created");
  const { stdout } = await run("git", ["log", "--oneline"], { cwd: dir });
  assert.equal(stdout.trim().split("\n").length, 1);
  assert.match(await fs.readFile(path.join(dir, ".gitignore"), "utf8"), /\.DS_Store/);
});

test("parses flags", () => {
  assert.deepEqual(
    parseInitArgs(["--content-dir", "~/p", "--name", "N", "--byline", "B", "--welcome-post", "--json"]),
    { help: false, json: true, contentDir: "~/p", name: "N", byline: "B", welcomePost: true, git: true },
  );
  assert.equal(parseInitArgs(["--no-git"]).git, false);
  assert.throws(() => parseInitArgs(["--bogus"]), UsageError);
  assert.throws(() => parseInitArgs(["--name"]), UsageError);
});

test("a name with a backslash or quote still gives a valid welcome post", async () => {
  const dir = path.join(await tmp(), "w");
  await initContentFolder({ dir, name: 'C:\\x "q"', byline: "B", git: false, welcomePost: true });
  const post = parseFrontmatter(await fs.readFile(path.join(dir, "posts", "welcome", "post.md"), "utf8"));
  assert.equal(post.data.title, 'Welcome to C:\\x "q"');
});
