import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { rebuildPost, splitPost } from "../lib/frontmatter-edit.ts";
import { savePost } from "../lib/save.ts";
import { postPath } from "../lib/posts.ts";
import { StudioError } from "../lib/errors.ts";

const FIXTURE = [
  "---",
  "# Comments in frontmatter must survive saves.",
  'title: "How to get started: a guide"',
  "slug: hello-world",
  "description: A long description that is well over eighty characters so that line folding would show up if it happened.",
  "topics: [testing, fixtures]",
  "answers:",
  "- What is a fixture?",
  "- Why test saves?",
  "",
  "status: draft",
  "---",
  "",
  "Body paragraph.",
  "",
  ':::prompt{title="A prompt"}',
  "Ask something.",
  ":::",
  "",
].join("\n");

const changedLines = (a: string, b: string) => {
  const x = a.split("\n");
  const y = b.split("\n");
  return y.filter((line, i) => line !== x[i]);
};

test("no changes and the same body give back the exact bytes", () => {
  const { body } = splitPost(FIXTURE);
  assert.equal(rebuildPost(FIXTURE, {}, body), FIXTURE);
});

test("changing one field changes only that line", () => {
  const { body } = splitPost(FIXTURE);
  const next = rebuildPost(FIXTURE, { status: "published" }, body);
  assert.deepEqual(changedLines(FIXTURE, next), ["status: published"]);
});

test("an empty value deletes the key; a new key is added", () => {
  const { body } = splitPost(FIXTURE);
  const next = rebuildPost(FIXTURE, { topics: null, subtitle: "New subtitle" }, body);
  assert.doesNotMatch(next, /topics:/);
  assert.match(next, /subtitle: New subtitle/);
  assert.match(next, /# Comments in frontmatter must survive saves\./);
});

test("body edits keep the frontmatter bytes", () => {
  const { body } = splitPost(FIXTURE);
  const next = rebuildPost(FIXTURE, {}, body + "New line.\n");
  assert.ok(next.startsWith(FIXTURE.slice(0, FIXTURE.indexOf("---\n\nBody") + 4)));
  assert.ok(next.endsWith("New line.\n"));
});

test("CRLF files stay CRLF", () => {
  const crlf = FIXTURE.replace(/\n/g, "\r\n");
  const { body } = splitPost(crlf);
  const next = rebuildPost(crlf, { status: "published" }, body);
  assert.doesNotMatch(next.replace(/\r\n/g, ""), /\n/);
});

test("splitPost exposes the frontmatter as data", () => {
  const { data } = splitPost(FIXTURE);
  assert.equal(data.title, "How to get started: a guide");
  assert.deepEqual(data.answers, ["What is a fixture?", "Why test saves?"]);
});

async function tempPost(): Promise<{ dir: string; file: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-save-"));
  const file = postPath(dir, "hello-world");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, FIXTURE);
  return { dir, file };
}

test("savePost writes the change and leaves no temp files", async () => {
  const { dir, file } = await tempPost();
  const { body } = splitPost(FIXTURE);
  await savePost(dir, "hello-world", { baseRaw: FIXTURE, changes: { status: "published" }, body });
  assert.match(await fs.readFile(file, "utf8"), /status: published/);
  assert.deepEqual(await fs.readdir(path.dirname(file)), ["post.md"]);
});

test("savePost refuses when the file changed on disk, unless forced", async () => {
  const { dir, file } = await tempPost();
  await fs.appendFile(file, "Edited elsewhere.\n");
  const { body } = splitPost(FIXTURE);
  await assert.rejects(
    savePost(dir, "hello-world", { baseRaw: FIXTURE, changes: {}, body: body + "Mine.\n" }),
    (err: StudioError) => err.status === 409,
  );
  await savePost(dir, "hello-world", { baseRaw: FIXTURE, changes: {}, body: body + "Mine.\n", force: true });
  const saved = await fs.readFile(file, "utf8");
  assert.match(saved, /Mine\./);
  assert.doesNotMatch(saved, /Edited elsewhere/);
});
