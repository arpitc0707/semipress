// cli/src/extensions/commands.ts
// `semi extension add|remove|list|regenerate`. See the design's §2.
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tablePrefix, type SecretDecl } from "@semipress/extension-api";
import { ConfigError } from "../errors.js";
import {
  checkCompatible,
  loadForCli,
  packageDir,
  readExtensionsFile,
  readPackage,
  staleRegistries,
  writeExtensionsFile,
  writeRegistries,
  type PackageInfo,
} from "./registry.js";
import { addSiteEntry, hasSiteEntry, removeSiteEntry } from "./site-entry.js";

const run = promisify(execFile);

export type Installer = { install(spec: string): Promise<string>; uninstall(pkg: string): Promise<void> };

async function rootDependencies(repoRoot: string): Promise<Record<string, string>> {
  const json = JSON.parse(await fs.readFile(path.join(repoRoot, "package.json"), "utf8"));
  return { ...(json.dependencies ?? {}) };
}

// Installs at the workspace root, so cli, web and studio all resolve it.
// The package's name is the dependency the install added.
export function npmInstaller(repoRoot: string): Installer {
  return {
    async install(spec) {
      const before = await rootDependencies(repoRoot);
      await run("npm", ["install", spec], { cwd: repoRoot });
      const after = await rootDependencies(repoRoot);
      const added = Object.keys(after).filter((name) => !(name in before));
      if (added.length === 1) return added[0];
      const same = Object.entries(after).find(([, value]) => value === spec || value.endsWith(spec));
      if (same) return same[0];
      throw new ConfigError(`Installed ${spec}, but couldn't tell which package it is. Add it with its package name, for example \`semi extension add semipress-ext-hello\`.`);
    },
    async uninstall(pkg) {
      await run("npm", ["uninstall", pkg], { cwd: repoRoot });
    },
  };
}

async function migrationsOf(info: PackageInfo): Promise<string[]> {
  const dir = path.join(info.dir, "migrations");
  const files = await fs.readdir(dir).catch(() => [] as string[]);
  return files.filter((f) => f.endsWith(".sql")).sort().map((f) => path.join(dir, f));
}

async function installedInfos(repoRoot: string): Promise<PackageInfo[]> {
  const { extensions } = await readExtensionsFile(repoRoot);
  return Promise.all(extensions.map((e) => readPackage(repoRoot, e.package)));
}

export type AddResult = {
  id: string;
  package: string;
  secrets: SecretDecl[];
  migrations: string[];
  siteEntry: "added" | "exists" | "no-content-dir";
};

export async function addExtension(opts: { repoRoot: string; contentDir?: string; spec: string; installer: Installer }): Promise<AddResult> {
  const { repoRoot, contentDir, spec, installer } = opts;
  const file = await readExtensionsFile(repoRoot);
  const pkg = await installer.install(spec);
  if (file.extensions.some((e) => e.package === pkg)) throw new ConfigError(`${pkg} is already installed.`);
  let info: PackageInfo;
  let meta: Awaited<ReturnType<typeof loadForCli>>["meta"];
  try {
    info = await readPackage(repoRoot, pkg);
    const owner = file.extensions.find((e) => e.id === info.id);
    if (owner) throw new ConfigError(`${owner.package} already uses the extension id "${info.id}".`);
    const others = await Promise.all(file.extensions.map(async (e) => loadForCli(await readPackage(repoRoot, e.package))));
    const loaded = await loadForCli(info);
    checkCompatible([...others, loaded]);
    meta = loaded.meta;
  } catch (err) {
    await installer.uninstall(pkg);
    throw err;
  }
  file.extensions.push({ id: info.id, package: pkg });
  await writeExtensionsFile(repoRoot, file);
  await writeRegistries(repoRoot, await installedInfos(repoRoot));
  let siteEntry: AddResult["siteEntry"] = "no-content-dir";
  if (contentDir) siteEntry = (await addSiteEntry(path.join(contentDir, "site.yml"), info.id, meta.exampleSettings)) ? "added" : "exists";
  return { id: info.id, package: pkg, secrets: meta.secrets ?? [], migrations: await migrationsOf(info), siteEntry };
}

export type RemoveResult = {
  package: string;
  folder: string;
  tablePrefix: string;
  siteEntryRemoved: boolean;
  /** Set when the package was removed but taking its entry out of site.yml failed. */
  siteEntryError?: string;
};

// Order: check site.yml first (a broken one fails before anything changes),
// then extensions.json and the registries, then npm uninstall, then the
// site.yml entry. A failure on that last step doesn't undo the removal: the
// result says so and the command tells the author to edit site.yml.
export async function removeExtension(opts: { repoRoot: string; contentDir?: string; id: string; installer: Installer }): Promise<RemoveResult> {
  const { repoRoot, contentDir, id, installer } = opts;
  const file = await readExtensionsFile(repoRoot);
  const entry = file.extensions.find((e) => e.id === id);
  if (!entry) throw new ConfigError(`The extension "${id}" isn't installed. Run \`semi extension list\` to see what is.`);
  const siteYml = contentDir ? path.join(contentDir, "site.yml") : undefined;
  const hasEntry = siteYml ? await hasSiteEntry(siteYml, id) : false;
  file.extensions = file.extensions.filter((e) => e.id !== id);
  await writeExtensionsFile(repoRoot, file);
  await writeRegistries(repoRoot, await installedInfos(repoRoot));
  try {
    await installer.uninstall(entry.package);
  } catch (err) {
    throw new ConfigError(
      `Took ${entry.package} out of extensions.json and the registry files, but npm couldn't uninstall it (${(err as Error).message}). Run \`npm uninstall ${entry.package}\` in your Semipress folder.`,
    );
  }
  const result: RemoveResult = { package: entry.package, folder: `${id}/`, tablePrefix: tablePrefix(id), siteEntryRemoved: false };
  if (siteYml && hasEntry) {
    try {
      result.siteEntryRemoved = await removeSiteEntry(siteYml, id);
    } catch (err) {
      result.siteEntryError = (err as Error).message;
    }
  }
  return result;
}

export type ListRow = {
  id: string;
  package: string;
  version: string;
  secrets: SecretDecl[];
  migrations: string[];
  siteEntry: boolean | null;
};

export async function listExtensions(opts: { repoRoot: string; contentDir?: string }): Promise<ListRow[]> {
  const rows: ListRow[] = [];
  for (const info of await installedInfos(opts.repoRoot)) {
    const { meta } = await loadForCli(info);
    rows.push({
      id: info.id,
      package: info.name,
      version: info.version,
      secrets: meta.secrets ?? [],
      migrations: await migrationsOf(info),
      siteEntry: opts.contentDir ? await hasSiteEntry(path.join(opts.contentDir, "site.yml"), info.id) : null,
    });
  }
  return rows;
}

export async function regenerate(repoRoot: string): Promise<void> {
  await writeRegistries(repoRoot, await installedInfos(repoRoot));
}

export async function checkRegistries(repoRoot: string): Promise<string[]> {
  return staleRegistries(repoRoot, await installedInfos(repoRoot));
}

export { packageDir };
