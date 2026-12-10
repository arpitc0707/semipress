import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MAX_WRITE_BYTES, listEntries, readEntry, removeEntry, resolveInside, writeEntry } from "../lib/extension-files.ts";
import { handlePanelOp } from "../lib/panel-ops.ts";
import { StudioError } from "../lib/errors.ts";

async function folder() {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "studio-ext-"));
  const root = path.join(parent, "hello");
  await fs.mkdir(root);
  await fs.writeFile(path.join(parent, "secret.txt"), "outside");
  return { parent, root };
}

const status = (code: number) => (err: unknown) => err instanceof StudioError && err.status === code;

test("paths must stay inside the folder", async () => {
  const { root } = await folder();
  assert.equal(await resolveInside(root, "a/b.md"), path.join(root, "a", "b.md"));
  for (const bad of ["/etc/passwd", "../secret.txt", "a/../../secret.txt", "a\\..\\..\\x", "a\0b", 3]) {
    await assert.rejects(resolveInside(root, bad), status(400), String(bad));
  }
});

test("a symlink that leads outside the folder is refused", async () => {
  const { parent, root } = await folder();
  await fs.symlink(parent, path.join(root, "escape"), "dir");
  await assert.rejects(resolveInside(root, "escape/secret.txt"), status(400));
  await assert.rejects(readEntry(root, "escape/secret.txt"), status(400));
});

test("write, list, read and remove", async () => {
  const { root } = await folder();
  await writeEntry(root, "notes/a.md", "Hello");
  await writeEntry(root, ".hidden", "x");
  assert.deepEqual(await listEntries(root), [{ path: "notes", type: "dir" }]);
  assert.deepEqual(await listEntries(root, "notes"), [{ path: "notes/a.md", type: "file" }]);
  assert.deepEqual(await readEntry(root, "notes/a.md"), { content: "Hello" });
  assert.deepEqual(await readEntry(root, "notes/a.md", "base64"), { content: Buffer.from("Hello").toString("base64") });
  await writeEntry(root, "img.bin", Buffer.from([1, 2, 3]).toString("base64"), "base64");
  assert.deepEqual([...(await fs.readFile(path.join(root, "img.bin")))], [1, 2, 3]);
  await removeEntry(root, "notes/a.md");
  await assert.rejects(readEntry(root, "notes/a.md"), status(404));
});

test("writes over 10 MB are refused", async () => {
  const { root } = await folder();
  await assert.rejects(writeEntry(root, "big.txt", "x".repeat(MAX_WRITE_BYTES + 1)), status(413));
});

test("handlePanelOp dispatches operations and returns context", async () => {
  const { root } = await folder();
  const panel = { folderAbs: root, settings: { greeting: "Hi" }, theme: { colors: {} } };
  await handlePanelOp(panel, "write", { path: "a.md", content: "A" });
  assert.deepEqual(await handlePanelOp(panel, "read", { path: "a.md" }), { content: "A" });
  assert.deepEqual(await handlePanelOp(panel, "list", {}), { entries: [{ path: "a.md", type: "file" }] });
  assert.deepEqual(await handlePanelOp(panel, "context", {}), { settings: { greeting: "Hi" }, theme: { colors: {} } });
  await assert.rejects(handlePanelOp(panel, "exec", {}), status(400));
  await assert.rejects(handlePanelOp(panel, "read", { path: "a.md", encoding: "latin1" }), status(400));
});
