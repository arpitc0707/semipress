// Reading and saving site.yml, and serving files from assets/ (fonts and
// images) to the Studio's own pages.
import fs from "node:fs/promises";
import path from "node:path";
import { parseDocument } from "yaml";
import {
  contrastRatio,
  DEFAULT_COLORS,
  FONT_TYPES,
  parseSiteYml,
  readFontFile,
  resolveSiteImages,
  resolveThemeFonts,
  themeCss,
  validateTheme,
  type FontFace,
  type Theme,
} from "@semipress/cli/lib";
import { StudioError } from "./errors";
import { hashText } from "./posts";
import { editYaml } from "./frontmatter-edit";
import { writeAtomic } from "./save";
import type { FrontmatterChanges } from "./diff";
import { assetUrl } from "./asset-url";

export const sitePath = (contentDir: string) => path.join(contentDir, "site.yml");

export { assetUrl } from "./asset-url";

export type SiteFile = { raw: string; hash: string; data: Record<string, unknown>; theme: Theme };

async function readRaw(contentDir: string): Promise<string> {
  return fs.readFile(sitePath(contentDir), "utf8").catch(() => {
    throw new StudioError("site.yml not found in the content folder", 404);
  });
}

function parseRaw(raw: string): Record<string, unknown> {
  const doc = parseDocument(raw);
  if (doc.errors.length) throw new StudioError(`site.yml is not valid YAML: ${doc.errors[0].message}. Fix it in a text editor.`, 422);
  const data = doc.toJS() ?? {};
  if (typeof data !== "object" || Array.isArray(data)) throw new StudioError("site.yml must be a YAML mapping. Fix it in a text editor.", 422);
  return data as Record<string, unknown>;
}

export async function readSite(contentDir: string): Promise<SiteFile> {
  const raw = await readRaw(contentDir);
  const data = parseRaw(raw);
  let theme: Theme = {};
  if (data.theme !== undefined && data.theme !== null) {
    try {
      theme = validateTheme(data.theme, "site.yml");
    } catch (err) {
      throw new StudioError((err as Error).message, 422);
    }
  }
  return { raw, hash: hashText(raw), data, theme };
}

// Drops empty parts, so a theme with nothing set removes the `theme` key.
export function cleanTheme(theme: Theme): Theme | null {
  const out: Theme = {};
  const colors = Object.fromEntries(Object.entries(theme.colors ?? {}).filter(([, v]) => v));
  if (Object.keys(colors).length) out.colors = colors;
  const fonts = Object.fromEntries(
    Object.entries(theme.fonts ?? {}).filter(([, f]) => f && (f.name?.trim() || f.files?.length)),
  );
  if (Object.keys(fonts).length) out.fonts = fonts;
  return Object.keys(out).length ? out : null;
}

async function checkTheme(contentDir: string, theme: Theme) {
  try {
    const valid = validateTheme(theme, "site.yml");
    return { valid, files: await resolveThemeFonts(valid, sitePath(contentDir)) };
  } catch (err) {
    throw new StudioError((err as Error).message, 422);
  }
}

// Runs the same checks `semi publish` runs, so the Studio never writes a
// site.yml that publishing would reject.
async function checkSite(contentDir: string, raw: string): Promise<void> {
  try {
    const data = parseSiteYml(raw, "site.yml");
    await resolveSiteImages(data, sitePath(contentDir));
    if (data.theme) await resolveThemeFonts(data.theme, sitePath(contentDir));
  } catch (err) {
    throw new StudioError((err as Error).message, 422);
  }
}

// Applies changes to top-level keys of site.yml (null removes a key),
// rewriting only those keys' lines. Refuses if site.yml changed since the
// Studio loaded it, unless forced.
export async function saveSite(
  contentDir: string,
  input: { baseRaw: string; changes: FrontmatterChanges; force?: boolean },
): Promise<{ hash: string; raw: string }> {
  const current = await readRaw(contentDir);
  if (!input.force && hashText(current) !== hashText(input.baseRaw)) {
    throw new StudioError("This file changed outside the Studio", 409);
  }
  const changes = { ...input.changes };
  if ("theme" in changes) {
    const cleaned = changes.theme ? cleanTheme(changes.theme as Theme) : null;
    changes.theme = cleaned ? (await checkTheme(contentDir, cleaned)).valid : null;
  }
  const base = input.force ? current : input.baseRaw;
  const next = editYaml(base, changes);
  await checkSite(contentDir, next);
  if (next !== current) await writeAtomic(sitePath(contentDir), next);
  return { hash: hashText(next), raw: next };
}

export type LinkPlace = "nav" | "footer";

// Appends a link to the nav or the footer links in site.yml, creating the list
// (and `footer`) if it's missing.
export async function addSiteLink(contentDir: string, place: LinkPlace, link: { label: string; href: string }): Promise<void> {
  const raw = await readRaw(contentDir);
  const data = parseRaw(raw);
  const changes: FrontmatterChanges = {};
  if (place === "nav") {
    changes.nav = [...(Array.isArray(data.nav) ? data.nav : []), link];
  } else {
    const footer = data.footer && typeof data.footer === "object" ? (data.footer as Record<string, unknown>) : {};
    changes.footer = { ...footer, links: [...(Array.isArray(footer.links) ? footer.links : []), link] };
  }
  await saveSite(contentDir, { baseRaw: raw, changes });
}

export type ThemePreview = { css: string; contrast: number };

// The CSS the site would get for this theme, with fonts served by the Studio.
export async function previewTheme(contentDir: string, theme: Theme): Promise<ThemePreview> {
  const cleaned = cleanTheme(theme);
  const colors = { ...DEFAULT_COLORS, ...(cleaned?.colors ?? {}) };
  const contrast = Math.round(contrastRatio(colors.text, colors.background) * 100) / 100;
  if (!cleaned) return { css: "", contrast };
  const { valid, files } = await checkTheme(contentDir, cleaned);
  return { css: themeCss(valid, files, (f) => assetUrl(f.rel)), contrast };
}

const IMAGE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};
const ASSET_TYPES: Record<string, string> = { ...FONT_TYPES, ...IMAGE_TYPES };

// Files under assets/ whose extension is in `types`, as content-folder paths.
async function listAssets(contentDir: string, types: Record<string, string>): Promise<string[]> {
  const root = path.join(contentDir, "assets");
  const entries = await fs.readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => e.isFile() && types[path.extname(e.name).toLowerCase()])
    .map((e) => path.relative(contentDir, path.join(e.parentPath, e.name)).split(path.sep).join("/"))
    .sort();
}

export const listImageFiles = (contentDir: string) => listAssets(contentDir, IMAGE_TYPES);

export type FontFileInfo = { path: string; face: FontFace | null };

// Every font file under assets/, with its weight and style (null when the
// file can't be read as a font).
export async function listFontFiles(contentDir: string): Promise<FontFileInfo[]> {
  const files = await listAssets(contentDir, FONT_TYPES);
  return Promise.all(
    files.map(async (rel) => {
      try {
        return { path: rel, face: readFontFile(await fs.readFile(path.join(contentDir, rel))) };
      } catch {
        return { path: rel, face: null };
      }
    }),
  );
}

// A font or image from assets/, for the Studio's own pages. Only those types,
// only inside assets/.
export async function readAsset(contentDir: string, rel: string): Promise<{ bytes: Buffer; type: string }> {
  const root = path.join(contentDir, "assets");
  const abs = path.resolve(contentDir, rel);
  const inside = path.relative(root, abs);
  const type = ASSET_TYPES[path.extname(abs).toLowerCase()];
  if (!rel || inside.startsWith("..") || path.isAbsolute(inside) || !type) {
    throw new StudioError(`Invalid asset path "${rel}"`, 400);
  }
  const bytes = await fs.readFile(abs).catch(() => {
    throw new StudioError(`File not found: ${rel}`, 404);
  });
  return { bytes, type };
}
