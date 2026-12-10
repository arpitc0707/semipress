// cli/src/extensions/runtime.ts
// Which installed extensions site.yml turns on, with their validated settings
// and content folders. See the design's §4.
import fs from "node:fs/promises";
import path from "node:path";
import type { RegisteredExtension } from "@semipress/extension-api";
import { ValidationError } from "../errors.js";

export const CORE_FOLDERS = ["posts", "pages", "series", "diagrams", "assets", "drafts"] as const;

export type EnabledExtension = { id: string; ext: RegisteredExtension; folder: string; settings: unknown };

type Entries = Record<string, { folder?: string; settings?: unknown } | null>;

function normalizeFolder(raw: string, id: string, siteYmlPath: string): string {
  const posix = path.posix.normalize(raw.replace(/\\/g, "/")).replace(/\/*$/, "/");
  if (posix.startsWith("/") || posix.startsWith("../") || posix === "./" || posix === "../") {
    throw new ValidationError(`"extensions.${id}.folder" in ${siteYmlPath} must be a folder inside the content folder, such as "${id}/"`);
  }
  const top = posix.split("/")[0];
  if ((CORE_FOLDERS as readonly string[]).includes(top.toLowerCase())) {
    throw new ValidationError(`"extensions.${id}.folder" in ${siteYmlPath} can't be inside ${top}/, which Semipress itself uses`);
  }
  return posix;
}

export function resolveEnabled(site: { extensions?: Entries | null }, siteYmlPath: string, installed: RegisteredExtension[]): EnabledExtension[] {
  const enabled: EnabledExtension[] = [];
  for (const [id, entry] of Object.entries(site.extensions ?? {})) {
    const ext = installed.find((e) => e.id === id);
    if (!ext) {
      throw new ValidationError(
        `${siteYmlPath} enables the extension "${id}", but it isn't installed. Run \`semi extension add <package>\` in your Semipress folder, or remove extensions.${id} from site.yml.`,
      );
    }
    const folder = normalizeFolder(entry?.folder ?? `${id}/`, id, siteYmlPath);
    let settings: unknown = entry?.settings;
    try {
      if (ext.meta.parseSettings) settings = ext.meta.parseSettings(entry?.settings);
    } catch (err) {
      const e = err as Error & { field?: string };
      if (e?.name === "SettingsError") {
        throw new ValidationError(`Invalid "extensions.${id}.settings.${e.field}" in ${siteYmlPath}: ${e.message}`);
      }
      throw err;
    }
    for (const other of enabled) {
      if (folder.startsWith(other.folder) || other.folder.startsWith(folder)) {
        throw new ValidationError(`The extensions "${id}" and "${other.id}" both use the folder ${folder} in ${siteYmlPath}; give each its own folder.`);
      }
    }
    enabled.push({ id, ext, folder, settings });
  }
  return enabled;
}

/** Every file under a folder, relative with "/" separators, sorted; dotfiles skipped. */
export async function listFolderFiles(folderAbs: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string, prefix: string) {
    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(path.join(dir, entry.name), rel);
      else if (entry.isFile()) out.push(rel);
    }
  }
  await walk(folderAbs, "");
  return out.sort();
}
