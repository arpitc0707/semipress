// cli/src/extensions/registry.ts
// Installed extensions: extensions.json lists them; this module reads their
// packages, checks they can live together, and writes the generated registry
// files each app imports. See docs/specs/2026-12-10-extensions-platform-design.md §1–§3.
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ID_RE, SUPPORTED_APIS, secretPrefix, type CliExtension, type ExtensionMeta } from "@semipress/extension-api";
import { ConfigError } from "../errors.js";

export const CORE_DIRECTIVES = ["prompt", "diagram", "subscribe", "series-list", "video"] as const;
export const PARTS = ["cli", "web", "web-client", "studio"] as const;
export type Part = (typeof PARTS)[number];

export const EXTENSIONS_FILE = "extensions.json";
export type InstalledEntry = { id: string; package: string };
export type ExtensionsFile = { extensions: InstalledEntry[] };

export async function readExtensionsFile(repoRoot: string): Promise<ExtensionsFile> {
  let raw: string;
  try {
    raw = await fs.readFile(path.join(repoRoot, EXTENSIONS_FILE), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { extensions: [] };
    throw err;
  }
  let data: Partial<ExtensionsFile>;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new ConfigError(`${EXTENSIONS_FILE} in ${repoRoot} isn't valid JSON (${(err as Error).message}). Fix it, or restore it from Git.`);
  }
  if (!Array.isArray(data?.extensions)) throw new ConfigError(`${EXTENSIONS_FILE} must hold { "extensions": [...] }.`);
  return { extensions: data.extensions };
}

export async function writeExtensionsFile(repoRoot: string, file: ExtensionsFile): Promise<void> {
  await fs.writeFile(path.join(repoRoot, EXTENSIONS_FILE), JSON.stringify(file, null, 2) + "\n");
}

export function packageDir(repoRoot: string, pkg: string): string {
  return path.join(repoRoot, "node_modules", ...pkg.split("/"));
}

export type PackageInfo = {
  id: string;
  api: number;
  name: string;
  version: string;
  dir: string;
  parts: Part[];
  exports: Record<string, unknown>;
};

export async function readPackage(repoRoot: string, pkg: string): Promise<PackageInfo> {
  const dir = packageDir(repoRoot, pkg);
  let json: Record<string, any>;
  try {
    json = JSON.parse(await fs.readFile(path.join(dir, "package.json"), "utf8"));
  } catch {
    throw new ConfigError(`Can't read ${pkg}'s package.json in ${dir}. Is it installed?`);
  }
  const field = json.semipress;
  if (!field || typeof field !== "object") {
    throw new ConfigError(`${pkg} isn't a Semipress extension: its package.json has no "semipress" field.`);
  }
  if (typeof field.id !== "string" || !ID_RE.test(field.id)) {
    throw new ConfigError(`${pkg} has an invalid extension id "${field.id}": use lowercase letters, digits and single hyphens.`);
  }
  if (!SUPPORTED_APIS.includes(field.api)) {
    throw new ConfigError(`${pkg} was built for extension API ${field.api}; this Semipress supports ${SUPPORTED_APIS.join(", ")}.`);
  }
  const exportsMap = json.exports && typeof json.exports === "object" ? (json.exports as Record<string, unknown>) : {};
  if (!("." in exportsMap)) throw new ConfigError(`${pkg} has no "." export (its extension metadata).`);
  const parts = PARTS.filter((p) => `./${p}` in exportsMap);
  return { id: field.id, api: field.api, name: pkg, version: String(json.version ?? ""), dir, parts, exports: exportsMap };
}

function exportFile(info: PackageInfo, subpath: string): string {
  const target = info.exports[subpath] as string | { import?: string; default?: string } | undefined;
  const file = typeof target === "string" ? target : (target?.import ?? target?.default);
  if (typeof file !== "string") throw new ConfigError(`${info.name}: can't resolve its "${subpath}" export.`);
  return path.join(info.dir, file);
}

async function importExport<T>(info: PackageInfo, subpath: string): Promise<T> {
  const mod = await import(pathToFileURL(exportFile(info, subpath)).href);
  return mod.default as T;
}

export type Loaded = { info: PackageInfo; meta: ExtensionMeta; cli?: CliExtension };

export async function loadForCli(info: PackageInfo): Promise<Loaded> {
  const meta = await importExport<ExtensionMeta>(info, ".");
  if (!meta || typeof meta.name !== "string") throw new ConfigError(`${info.name}'s "." export must default-export defineExtension({ name, ... }).`);
  const cli = info.parts.includes("cli") ? await importExport<CliExtension>(info, "./cli") : undefined;
  return { info, meta, cli };
}

// Everything that would make two installed extensions (or an extension and
// the core) step on each other. Throws on the first problem.
export function checkCompatible(all: Loaded[]): void {
  const ids = new Set<string>();
  const directives = new Map<string, string>(CORE_DIRECTIVES.map((name) => [name, "the core"]));
  for (const x of all) {
    if (ids.has(x.info.id)) throw new ConfigError(`Two installed extensions use the id "${x.info.id}".`);
    ids.add(x.info.id);
    const prefix = secretPrefix(x.info.id);
    for (const secret of x.meta.secrets ?? []) {
      if (!secret.name.startsWith(prefix)) {
        throw new ConfigError(`${x.info.name} declares the secret ${secret.name}; an extension's secrets must start with ${prefix}.`);
      }
    }
    for (const name of Object.keys(x.cli?.directives ?? {})) {
      const owner = directives.get(name);
      if (owner) throw new ConfigError(`${x.info.name} defines the directive ::${name}, which ${owner} already uses.`);
      directives.set(name, `the extension "${x.info.id}"`);
    }
  }
}

type AppRegistry = { file: string; type: "RegisteredExtension" | "RegisteredClientExtension"; parts: [string, string][] };

const APPS: AppRegistry[] = [
  { file: "cli/src/extensions.generated.ts", type: "RegisteredExtension", parts: [[".", "meta"], ["./cli", "cli"]] },
  { file: "web/extensions.generated.ts", type: "RegisteredExtension", parts: [[".", "meta"], ["./web", "web"]] },
  { file: "web/extensions.client.generated.ts", type: "RegisteredClientExtension", parts: [["./web-client", "webClient"]] },
  { file: "studio/extensions.generated.ts", type: "RegisteredExtension", parts: [[".", "meta"], ["./studio", "studio"]] },
];

const HEADER = "// Generated by `semi extension` from extensions.json. Do not edit.\n";

function generateOne(app: AppRegistry, infos: PackageInfo[]): string {
  const imports: string[] = [];
  const rows: string[] = [];
  infos.forEach((info, i) => {
    const fields = [`id: ${JSON.stringify(info.id)}`];
    if (app.type === "RegisteredExtension") fields.push(`package: ${JSON.stringify(info.name)}`);
    for (const [subpath, key] of app.parts) {
      if (subpath !== "." && !info.parts.includes(subpath.slice(2) as Part)) continue;
      const variable = `${key}_${i}`;
      const specifier = subpath === "." ? info.name : `${info.name}/${subpath.slice(2)}`;
      imports.push(`import ${variable} from ${JSON.stringify(specifier)};`);
      fields.push(`${key}: ${variable}`);
    }
    rows.push(`  { ${fields.join(", ")} },`);
  });
  return [
    HEADER,
    `import type { ${app.type} } from "@semipress/extension-api";`,
    ...imports,
    "",
    rows.length ? `export const extensions: ${app.type}[] = [\n${rows.join("\n")}\n];` : `export const extensions: ${app.type}[] = [];`,
    "",
  ].join("\n");
}

export function generateRegistries(infos: PackageInfo[]): { file: string; content: string }[] {
  return APPS.map((app) => ({ file: app.file, content: generateOne(app, infos) }));
}

export async function writeRegistries(repoRoot: string, infos: PackageInfo[]): Promise<void> {
  for (const { file, content } of generateRegistries(infos)) {
    const full = path.join(repoRoot, file);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content);
  }
}

/** Generated files whose contents don't match extensions.json. */
export async function staleRegistries(repoRoot: string, infos: PackageInfo[]): Promise<string[]> {
  const stale: string[] = [];
  for (const { file, content } of generateRegistries(infos)) {
    const current = await fs.readFile(path.join(repoRoot, file), "utf8").catch(() => null);
    if (current !== content) stale.push(file);
  }
  return stale;
}
