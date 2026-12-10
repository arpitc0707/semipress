// studio/lib/extensions.ts
// The panels of the extensions this content folder's site.yml turns on.
import fs from "node:fs/promises";
import path from "node:path";
import type { RegisteredExtension } from "@semipress/extension-api";
import { parseSiteYml, resolveEnabled } from "@semipress/cli/lib";
import { extensions } from "@/extensions.generated";
import { StudioError } from "./errors";

// The Studio runs from studio/, so the repo root (and node_modules) is one up.
const REPO_ROOT = path.resolve(process.cwd(), "..");

export type PanelInfo = {
  id: string;
  label: string;
  entryFile: string;
  assetsDir: string;
  allow: string[];
  folderAbs: string;
  settings: unknown;
  theme: unknown;
};

async function enabled(contentDir: string, registry: RegisteredExtension[]) {
  const siteYml = path.join(contentDir, "site.yml");
  const site = parseSiteYml(await fs.readFile(siteYml, "utf8"), siteYml);
  return { site, list: resolveEnabled(site, "site.yml", registry) };
}

export async function panelsFor(contentDir: string, registry: RegisteredExtension[] = extensions): Promise<{ id: string; label: string }[]> {
  try {
    const { list } = await enabled(contentDir, registry);
    return list.filter((e) => e.ext.studio?.panel).map((e) => ({ id: e.id, label: e.ext.studio!.panel!.label }));
  } catch {
    return [];
  }
}

// The panels for the Studio's header, read on the server so every page has
// them on first render. Never throws: without a content folder there are none.
export async function navPanels(
  contentDir: string | undefined = process.env.STUDIO_CONTENT_DIR,
  registry: RegisteredExtension[] = extensions,
): Promise<{ id: string; label: string }[]> {
  return contentDir ? panelsFor(path.resolve(contentDir), registry) : [];
}

export async function panelFor(contentDir: string, id: string, registry: RegisteredExtension[] = extensions): Promise<PanelInfo> {
  const { site, list } = await enabled(contentDir, registry);
  const e = list.find((x) => x.id === id);
  const panel = e?.ext.studio?.panel;
  if (!e || !panel) throw new StudioError(`No panel for the extension "${id}".`, 404);
  const packageDir = path.join(REPO_ROOT, "node_modules", ...e.ext.package.split("/"));
  return {
    id,
    label: panel.label,
    entryFile: path.posix.basename(panel.entry),
    assetsDir: path.join(packageDir, path.posix.dirname(panel.entry)),
    allow: panel.allow ?? [],
    folderAbs: path.join(contentDir, e.folder),
    settings: e.settings,
    theme: site.theme ?? null,
  };
}
