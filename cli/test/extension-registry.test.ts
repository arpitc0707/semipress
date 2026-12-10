import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkCompatible,
  generateRegistries,
  loadForCli,
  readExtensionsFile,
  readPackage,
  staleRegistries,
  type Loaded,
} from "../src/extensions/registry.ts";
import { ConfigError } from "../src/errors.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLE = path.join(REPO, "packages", "example-extension");

// A throwaway repo root whose node_modules holds the given packages.
export async function tempRepo(packages: Record<string, string | object> = {}): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "semi-ext-"));
  await fs.mkdir(path.join(root, "node_modules"), { recursive: true });
  for (const [name, source] of Object.entries(packages)) {
    const dir = path.join(root, "node_modules", ...name.split("/"));
    await fs.mkdir(path.dirname(dir), { recursive: true });
    if (typeof source === "string") await fs.symlink(source, dir, "dir");
    else {
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "package.json"), JSON.stringify(source));
    }
  }
  return root;
}

test("readPackage reads the example's id, api and parts", async () => {
  const root = await tempRepo({ "semipress-ext-hello": EXAMPLE });
  const info = await readPackage(root, "semipress-ext-hello");
  assert.equal(info.id, "hello");
  assert.equal(info.api, 1);
  assert.deepEqual(info.parts, ["cli", "web", "web-client", "studio"]);
});

test("readPackage refuses packages that aren't valid extensions", async () => {
  const root = await tempRepo({
    plain: { name: "plain", exports: { ".": "./x.js" } },
    "bad-id": { name: "bad-id", semipress: { id: "Bad_Id", api: 1 }, exports: { ".": "./x.js" } },
    future: { name: "future", semipress: { id: "future", api: 2 }, exports: { ".": "./x.js" } },
    nometa: { name: "nometa", semipress: { id: "nometa", api: 1 }, exports: { "./cli": "./x.js" } },
  });
  await assert.rejects(readPackage(root, "plain"), (e: Error) => e instanceof ConfigError && /no "semipress" field/.test(e.message));
  await assert.rejects(readPackage(root, "bad-id"), /invalid extension id "Bad_Id"/);
  await assert.rejects(readPackage(root, "future"), /built for extension API 2/);
  await assert.rejects(readPackage(root, "nometa"), /no "\." export/);
  await assert.rejects(readPackage(root, "missing"), /Is it installed\?/);
});

test("loadForCli imports the metadata and the CLI part", async () => {
  const root = await tempRepo({ "semipress-ext-hello": EXAMPLE });
  const loaded = await loadForCli(await readPackage(root, "semipress-ext-hello"));
  assert.equal(loaded.meta.name, "Hello");
  assert.ok(loaded.cli?.directives?.greet);
});

const fake = (id: string, over: Partial<Loaded> = {}): Loaded => ({
  info: { id, api: 1, name: `ext-${id}`, version: "1.0.0", dir: "/x", parts: ["cli"], exports: {} },
  meta: { name: id },
  ...over,
});

test("checkCompatible refuses clashes and badly named secrets", () => {
  assert.doesNotThrow(() => checkCompatible([fake("a"), fake("b")]));
  assert.throws(() => checkCompatible([fake("a"), fake("a")]), /Two installed extensions use the id "a"/);
  assert.throws(
    () => checkCompatible([fake("a", { meta: { name: "a", secrets: [{ name: "KEY", required: true, description: "" }] } })]),
    /declares the secret KEY; an extension's secrets must start with A_/,
  );
  const directive = { kind: "leaf" as const, html: () => "", email: () => null };
  assert.throws(() => checkCompatible([fake("a", { cli: { directives: { diagram: directive } } })]), /::diagram, which the core already uses/);
  assert.throws(
    () => checkCompatible([fake("a", { cli: { directives: { x: directive } } }), fake("b", { cli: { directives: { x: directive } } })]),
    /::x, which the extension "a" already uses/,
  );
});

test("generateRegistries imports each part an extension has", async () => {
  const root = await tempRepo({ "semipress-ext-hello": EXAMPLE });
  const files = Object.fromEntries(generateRegistries([await readPackage(root, "semipress-ext-hello")]).map((f) => [f.file, f.content]));
  assert.deepEqual(Object.keys(files).sort(), [
    "cli/src/extensions.generated.ts",
    "studio/extensions.generated.ts",
    "web/extensions.client.generated.ts",
    "web/extensions.generated.ts",
  ]);
  assert.match(files["cli/src/extensions.generated.ts"], /import meta_0 from "semipress-ext-hello";/);
  assert.match(files["cli/src/extensions.generated.ts"], /import cli_0 from "semipress-ext-hello\/cli";/);
  assert.match(files["cli/src/extensions.generated.ts"], /\{ id: "hello", package: "semipress-ext-hello", meta: meta_0, cli: cli_0 \}/);
  assert.match(files["web/extensions.client.generated.ts"], /import webClient_0 from "semipress-ext-hello\/web-client";/);
  assert.doesNotMatch(files["web/extensions.client.generated.ts"], /meta_0/);
});

test("the committed registries match extensions.json", async () => {
  const { extensions } = await readExtensionsFile(REPO);
  const infos = await Promise.all(extensions.map((e) => readPackage(REPO, e.package)));
  assert.deepEqual(await staleRegistries(REPO, infos), []);
});
