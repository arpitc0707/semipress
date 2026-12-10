import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { settingsError, type RegisteredExtension } from "@semipress/extension-api";
import { listFolderFiles, resolveEnabled } from "../src/extensions/runtime.ts";
import { parseSiteYml } from "../src/sync/sync-site.ts";
import { ValidationError } from "../src/errors.ts";

const ext = (id: string, parseSettings?: (raw: unknown) => unknown): RegisteredExtension => ({ id, package: `ext-${id}`, meta: { name: id, parseSettings } });
const installed = [
  ext("hello", (raw) => {
    if (raw !== undefined && typeof (raw as any).greeting !== "string") throw settingsError("greeting", "expected a string");
    return { greeting: (raw as any)?.greeting ?? "Hello" };
  }),
  ext("other"),
];

test("parseSiteYml validates the extensions mapping", () => {
  const base = "site_title: T\nhero:\n  headline: H\n";
  assert.deepEqual(parseSiteYml(base + "extensions:\n  hello:\n    settings:\n      greeting: Hi\n", "site.yml").extensions, { hello: { settings: { greeting: "Hi" } } });
  assert.throws(() => parseSiteYml(base + "extensions: [hello]\n", "site.yml"), /Invalid "extensions"/);
  assert.throws(() => parseSiteYml(base + "extensions:\n  Bad_Id: {}\n", "site.yml"), /Invalid "extensions.Bad_Id"/);
  assert.throws(() => parseSiteYml(base + "extensions:\n  hello:\n    folder: 3\n", "site.yml"), /Invalid "extensions.hello.folder"/);
});

test("an entry with no settings gets the extension's defaults and folder <id>/", () => {
  const [e] = resolveEnabled({ extensions: { hello: null } }, "site.yml", installed);
  assert.deepEqual([e.id, e.folder, e.settings], ["hello", "hello/", { greeting: "Hello" }]);
});

test("settings errors name site.yml, the extension and the field", () => {
  assert.throws(
    () => resolveEnabled({ extensions: { hello: { settings: { greeting: 3 } } } }, "site.yml", installed),
    (err: Error) => err instanceof ValidationError && err.message === 'Invalid "extensions.hello.settings.greeting" in site.yml: expected a string',
  );
});

test("an entry for an extension that isn't installed fails", () => {
  assert.throws(() => resolveEnabled({ extensions: { missing: {} } }, "site.yml", installed), /enables the extension "missing", but it isn't installed/);
});

test("folders must stay inside the content folder, out of core folders and apart", () => {
  const folder = (f: string, id = "hello") => () => resolveEnabled({ extensions: { [id]: { folder: f } } }, "site.yml", installed);
  assert.equal(folder("notes")()[0].folder, "notes/");
  assert.equal(folder("a/b/")()[0].folder, "a/b/");
  assert.throws(folder("../x"), /must be a folder inside the content folder/);
  assert.throws(folder("/abs"), /must be a folder inside the content folder/);
  assert.throws(folder("."), /must be a folder inside the content folder/);
  assert.throws(folder("posts/hello"), /can't be inside posts\//);
  // Case-insensitive file systems (macOS, Windows) treat Posts/ as posts/.
  assert.throws(folder("Posts/hello"), /can't be inside Posts\//);
  assert.throws(folder("DRAFTS"), /can't be inside DRAFTS\//);
  assert.throws(
    () => resolveEnabled({ extensions: { hello: { folder: "x" }, other: { folder: "x/y" } } }, "site.yml", installed),
    /"other" and "hello" both use the folder/,
  );
});

test("listFolderFiles lists files recursively, sorted, without dotfiles", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-folder-"));
  await fs.mkdir(path.join(dir, "sub"));
  for (const f of ["b.md", "a.md", ".hidden", "sub/c.md"]) await fs.writeFile(path.join(dir, f), "x");
  assert.deepEqual(await listFolderFiles(dir), ["a.md", "b.md", "sub/c.md"]);
  assert.deepEqual(await listFolderFiles(path.join(dir, "nope")), []);
});
