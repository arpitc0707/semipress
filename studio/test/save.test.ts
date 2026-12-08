import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { rebuildPost, splitPost } from "../lib/frontmatter-edit.ts";
import { savePost, withPreviousSlug } from "../lib/save.ts";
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

// Hand-formatted frontmatter: a trailing comment after extra spaces, 2-space
// list indents, a folded summary wrapped by hand, comments between keys.
const HAND = [
  "---",
  "# top comment",
  "title: Hello   # working title",
  "slug: hello",
  'subtitle: "Quoted: yes"',
  "topics: [a, b]",
  "answers:",
  "    - one",
  "    - two",
  "",
  "# about the summary",
  "summary: >-",
  "  A long summary that I wrapped",
  "  across two lines myself.",
  "status: draft",
  "---",
  "",
  "Body.",
  "",
].join("\n");

const edit = (changes: Record<string, unknown>) => rebuildPost(HAND, changes, splitPost(HAND).body);
const swap = (from: string, to: string) => {
  assert.ok(HAND.includes(from), `fixture has ${JSON.stringify(from)}`);
  return HAND.replace(from, to);
};

test("adding a field appends one line and leaves every other byte alone", () => {
  assert.equal(edit({ level: "beginner" }), swap("status: draft\n---", "status: draft\nlevel: beginner\n---"));
});

test("changing a field keeps its trailing comment and spacing", () => {
  assert.equal(edit({ title: "Hi there" }), swap("title: Hello   # working title", "title: Hi there   # working title"));
});

test("a changed field keeps its quoting and flow style", () => {
  assert.equal(edit({ subtitle: "Still: quoted" }), swap('subtitle: "Quoted: yes"', 'subtitle: "Still: quoted"'));
  assert.equal(edit({ topics: ["a", "b", "c"] }), swap("topics: [a, b]", "topics: [a, b, c]"));
});

test("changing a block list replaces only its lines", () => {
  assert.equal(edit({ answers: ["one", "two", "three"] }), swap("answers:\n    - one\n    - two\n", "answers:\n  - one\n  - two\n  - three\n"));
});

test("clearing a field removes only its lines and keeps the comment above it", () => {
  assert.equal(edit({ summary: null }), swap("summary: >-\n  A long summary that I wrapped\n  across two lines myself.\n", ""));
  assert.equal(edit({ topics: null }), swap("topics: [a, b]\n", ""));
});

test("several changes at once each touch only their own lines", () => {
  const expected = swap("slug: hello\n", "slug: hi\n").replace("status: draft\n", "status: published\nlevel: advanced\n");
  assert.equal(edit({ slug: "hi", status: "published", level: "advanced" }), expected);
});

test("CRLF files get CRLF in the edited lines", () => {
  const crlf = HAND.replace(/\n/g, "\r\n");
  const next = rebuildPost(crlf, { title: "Hi", level: "beginner" }, splitPost(crlf).body);
  assert.equal(next, crlf.replace("title: Hello", "title: Hi").replace("status: draft\r\n", "status: draft\r\nlevel: beginner\r\n"));
});

test("clearing the last field leaves no blank line behind", () => {
  assert.equal(edit({ status: null }), swap("status: draft\n---", "---"));
});

test("filling in a field written with no value replaces just that line", () => {
  const empty = "---\ntitle: A   # keep\nsubtitle:\nslug: a\n---\nBody.\n";
  assert.equal(rebuildPost(empty, { subtitle: "Now set" }, "Body.\n"), empty.replace("subtitle:\n", "subtitle: Now set\n"));
});

test("frontmatter written as a flow map still saves correct values", () => {
  const flow = "---\n{title: A, slug: a}\n---\nBody.\n";
  const next = rebuildPost(flow, { title: "B" }, "Body.\n");
  assert.deepEqual(splitPost(next).data, { title: "B", slug: "a" });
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

test("inside a rewritten block, untouched values keep their quoting", async () => {
  const { editYaml } = await import("../lib/frontmatter-edit.ts");
  const yml = "hero:\n  headline: \"Old\"\n  subheadline: 'Keep: quotes'\nnav:\n  - label: \"About\"\n    href: \"/about\"\n";
  assert.equal(
    editYaml(yml, { hero: { headline: "New", subheadline: "Keep: quotes" } }),
    yml.replace('"Old"', '"New"'),
  );
  assert.equal(
    editYaml(yml, { nav: [{ label: "About", href: "/about" }, { label: "Now", href: "/now" }] }),
    yml + "  - label: Now\n    href: /now\n",
  );
});

test("records a published post's old slug in previous_slugs; renaming back removes it", () => {
  const base = { slug: "old", status: "published" };
  assert.deepEqual(withPreviousSlug({ slug: "new" }, base, "new"), { slug: "new", previous_slugs: ["old"] });
  assert.deepEqual(withPreviousSlug({ slug: "new" }, { slug: "old", status: "draft" }, "new"), { slug: "new" });
  assert.deepEqual(withPreviousSlug({ slug: "first" }, { slug: "new", status: "published", previous_slugs: ["first"] }, "first"), {
    slug: "first",
    previous_slugs: ["new"],
  });
});

test("saving a new slug renames the folder (outside Git: nothing to commit)", async () => {
  const { dir } = await tempPost();
  const { body } = splitPost(FIXTURE);
  const r = await savePost(dir, "hello-world", { baseRaw: FIXTURE, changes: { slug: "hello-again" }, body });
  assert.equal(r.folder, "hello-again");
  assert.equal(r.rename?.status, "not-a-repo");
  assert.match(await fs.readFile(postPath(dir, "hello-again"), "utf8"), /slug: hello-again/);
  await assert.rejects(fs.access(path.join(dir, "posts", "hello-world")));
});

test("saving a new slug is refused, unwritten, when that folder exists", async () => {
  const { dir, file } = await tempPost();
  await fs.mkdir(path.join(dir, "posts", "taken"), { recursive: true });
  const { body } = splitPost(FIXTURE);
  await assert.rejects(
    savePost(dir, "hello-world", { baseRaw: FIXTURE, changes: { slug: "taken" }, body }),
    (e: StudioError) => e.status === 422 && /already exists/.test(e.message),
  );
  assert.equal(await fs.readFile(file, "utf8"), FIXTURE);
});
