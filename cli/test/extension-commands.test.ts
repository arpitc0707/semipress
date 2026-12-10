import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";
import { addExtension, checkRegistries, listExtensions, removeExtension, type Installer } from "../src/extensions/commands.ts";
import { addSiteEntry, removeSiteEntry } from "../src/extensions/site-entry.ts";
import { ConfigError } from "../src/errors.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLE = path.join(REPO, "packages", "example-extension");

const SITE = "# My site\nsite_title: Test   # short\nhero:\n  headline: H\n";

async function setup() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "semi-ext-cmd-"));
  await fs.mkdir(path.join(root, "node_modules"), { recursive: true });
  await fs.writeFile(path.join(root, "extensions.json"), '{ "extensions": [] }\n');
  const content = await fs.mkdtemp(path.join(os.tmpdir(), "semi-ext-content-"));
  await fs.writeFile(path.join(content, "site.yml"), SITE);
  const calls: string[] = [];
  // Installs by symlinking: spec "hello" → the example; "future" → a package built for API 2.
  const installer: Installer = {
    async install(spec) {
      calls.push(`install ${spec}`);
      if (spec === "hello") {
        await fs.symlink(EXAMPLE, path.join(root, "node_modules", "semipress-ext-hello"), "dir").catch(() => {});
        return "semipress-ext-hello";
      }
      const dir = path.join(root, "node_modules", "future");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "future", semipress: { id: "future", api: 2 }, exports: { ".": "./x.js" } }));
      return "future";
    },
    async uninstall(pkg) {
      calls.push(`uninstall ${pkg}`);
      await fs.rm(path.join(root, "node_modules", pkg), { recursive: true, force: true });
    },
  };
  return { root, content, installer, calls };
}

test("addSiteEntry keeps comments and adds the example settings as a comment", async () => {
  const { content } = await setup();
  const file = path.join(content, "site.yml");
  assert.equal(await addSiteEntry(file, "hello", "greeting: Hi"), true);
  assert.equal(await addSiteEntry(file, "hello", "greeting: Hi"), false);
  const raw = await fs.readFile(file, "utf8");
  assert.match(raw, /^# My site/);
  assert.match(raw, /site_title: Test {3}# short/);
  assert.match(raw, /#\s*greeting: Hi/);
  assert.deepEqual((yaml.load(raw) as any).extensions, { hello: { folder: "hello/" } });
  assert.equal(await removeSiteEntry(file, "hello"), true);
  assert.equal((yaml.load(await fs.readFile(file, "utf8")) as any).extensions, undefined);
});

test("removing a non-last entry keeps the next entry's indent and its comment block", async () => {
  const { content } = await setup();
  const file = path.join(content, "site.yml");
  await addSiteEntry(file, "one", "a: 1");
  await addSiteEntry(file, "two", "b: 2");
  assert.equal(await removeSiteEntry(file, "one"), true);
  const raw = await fs.readFile(file, "utf8");
  assert.deepEqual((yaml.load(raw) as any).extensions, { two: { folder: "two/" } });
  assert.match(raw, /#\s*b: 2/);
  assert.doesNotMatch(raw, /#\s*a: 1/);
  assert.ok(raw.startsWith(SITE));
});

test("removing the last of two entries leaves the first intact", async () => {
  const { content } = await setup();
  const file = path.join(content, "site.yml");
  await addSiteEntry(file, "one", "a: 1");
  await addSiteEntry(file, "two", "b: 2");
  assert.equal(await removeSiteEntry(file, "two"), true);
  const raw = await fs.readFile(file, "utf8");
  assert.deepEqual((yaml.load(raw) as any).extensions, { one: { folder: "one/" } });
  assert.match(raw, /#\s*a: 1/);
  assert.doesNotMatch(raw, /b: 2/);
});

test("removing the only entry keeps the author's text after it", async () => {
  const { content } = await setup();
  const file = path.join(content, "site.yml");
  const tail = "\n# footer\nb: 2\n";
  await fs.writeFile(file, `a: 1\nextensions:  # ext\n  hello:\n    folder: hello/\n    # settings:\n    #   x: 1\n${tail}`);
  assert.equal(await removeSiteEntry(file, "hello"), true);
  assert.equal(await fs.readFile(file, "utf8"), `a: 1\n${tail}`);
});

test("site-entry functions throw ConfigError for a site.yml with syntax errors", async () => {
  const { content } = await setup();
  const file = path.join(content, "site.yml");
  await fs.writeFile(file, "a: [1\nb: : 2\n");
  await assert.rejects(addSiteEntry(file, "x"), ConfigError);
  await assert.rejects(removeSiteEntry(file, "x"), ConfigError);
});

test("add installs, records, generates and adds the site.yml entry", async () => {
  const { root, content, installer } = await setup();
  const result = await addExtension({ repoRoot: root, contentDir: content, spec: "hello", installer });
  assert.equal(result.id, "hello");
  assert.equal(result.siteEntry, "added");
  assert.deepEqual(result.secrets.map((s) => s.name), ["HELLO_API_KEY"]);
  assert.deepEqual(result.migrations.map((m) => path.basename(m)), ["0001_note.sql"]);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, "extensions.json"), "utf8")), {
    extensions: [{ id: "hello", package: "semipress-ext-hello" }],
  });
  assert.match(await fs.readFile(path.join(root, "cli/src/extensions.generated.ts"), "utf8"), /semipress-ext-hello\/cli/);
  assert.deepEqual(await checkRegistries(root), []);
  const rows = await listExtensions({ repoRoot: root, contentDir: content });
  assert.deepEqual(rows.map((r) => [r.id, r.version, r.siteEntry]), [["hello", "0.1.0", true]]);
});

test("adding an installed extension again fails and keeps it installed", async () => {
  const { root, content, installer, calls } = await setup();
  await addExtension({ repoRoot: root, contentDir: content, spec: "hello", installer });
  await assert.rejects(addExtension({ repoRoot: root, contentDir: content, spec: "hello", installer }), /already installed/);
  assert.ok(!calls.includes("uninstall semipress-ext-hello"));
});

test("a refused package is uninstalled and nothing else changes", async () => {
  const { root, content, installer, calls } = await setup();
  await assert.rejects(addExtension({ repoRoot: root, contentDir: content, spec: "future", installer }), /built for extension API 2/);
  assert.ok(calls.includes("uninstall future"));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, "extensions.json"), "utf8")), { extensions: [] });
  assert.equal(await fs.readFile(path.join(content, "site.yml"), "utf8"), SITE);
});

test("remove uninstalls, regenerates and removes the entry, leaving content alone", async () => {
  const { root, content, installer, calls } = await setup();
  await addExtension({ repoRoot: root, contentDir: content, spec: "hello", installer });
  await fs.mkdir(path.join(content, "hello"));
  await fs.writeFile(path.join(content, "hello", "a.md"), "A");
  const result = await removeExtension({ repoRoot: root, contentDir: content, id: "hello", installer });
  assert.equal(result.package, "semipress-ext-hello");
  assert.equal(result.tablePrefix, "ext_hello_");
  assert.equal(result.siteEntryRemoved, true);
  assert.ok(calls.includes("uninstall semipress-ext-hello"));
  assert.match(await fs.readFile(path.join(root, "cli/src/extensions.generated.ts"), "utf8"), /RegisteredExtension\[\] = \[\];/);
  assert.equal(await fs.readFile(path.join(content, "hello", "a.md"), "utf8"), "A");
  await assert.rejects(removeExtension({ repoRoot: root, contentDir: content, id: "hello", installer }), /isn't installed/);
});

test("remove with a broken site.yml fails before anything changes", async () => {
  const { root, content, installer, calls } = await setup();
  await addExtension({ repoRoot: root, contentDir: content, spec: "hello", installer });
  const extensionsJson = await fs.readFile(path.join(root, "extensions.json"), "utf8");
  const generated = await fs.readFile(path.join(root, "cli/src/extensions.generated.ts"), "utf8");
  await fs.writeFile(path.join(content, "site.yml"), "a: [1\nb: : 2\n");
  await assert.rejects(removeExtension({ repoRoot: root, contentDir: content, id: "hello", installer }), ConfigError);
  assert.ok(!calls.includes("uninstall semipress-ext-hello"));
  assert.equal(await fs.readFile(path.join(root, "extensions.json"), "utf8"), extensionsJson);
  assert.equal(await fs.readFile(path.join(root, "cli/src/extensions.generated.ts"), "utf8"), generated);
});

test("remove updates extensions.json and the registries before it uninstalls the package", async () => {
  const { root, content, installer } = await setup();
  await addExtension({ repoRoot: root, contentDir: content, spec: "hello", installer });
  let seen = "";
  const watching: Installer = {
    install: installer.install,
    async uninstall(pkg) {
      seen = await fs.readFile(path.join(root, "extensions.json"), "utf8");
      await installer.uninstall(pkg);
    },
  };
  await removeExtension({ repoRoot: root, contentDir: content, id: "hello", installer: watching });
  assert.deepEqual(JSON.parse(seen), { extensions: [] });
});

test("when the site.yml edit fails after the package is removed, remove reports it instead of throwing", async () => {
  const { root, content, installer, calls } = await setup();
  await addExtension({ repoRoot: root, contentDir: content, spec: "hello", installer });
  const site = path.join(content, "site.yml");
  await fs.chmod(site, 0o444);
  try {
    const result = await removeExtension({ repoRoot: root, contentDir: content, id: "hello", installer });
    assert.equal(result.siteEntryRemoved, false);
    assert.match(result.siteEntryError ?? "", /./);
    assert.ok(calls.includes("uninstall semipress-ext-hello"));
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, "extensions.json"), "utf8")), { extensions: [] });
  } finally {
    await fs.chmod(site, 0o644);
  }
});
