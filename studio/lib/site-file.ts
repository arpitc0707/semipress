// Reading and saving the theme in site.yml, and serving font files from
// assets/ to the Studio's own pages.
import fs from "node:fs/promises";
import path from "node:path";
import { parseDocument } from "yaml";
import {
  contrastRatio,
  DEFAULT_COLORS,
  FONT_TYPES,
  readFontFile,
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

export const sitePath = (contentDir: string) => path.join(contentDir, "site.yml");

// Studio URL for a font file in the content folder (served by /api/asset).
export const assetUrl = (rel: string) => `/api/asset?path=${encodeURIComponent(rel)}`;

export type SiteTheme = { raw: string; hash: string; theme: Theme };

export async function readSite(contentDir: string): Promise<SiteTheme> {
  const file = sitePath(contentDir);
  const raw = await fs.readFile(file, "utf8").catch(() => {
    throw new StudioError("site.yml not found in the content folder", 404);
  });
  const doc = parseDocument(raw);
  if (doc.errors.length) throw new StudioError(`site.yml is not valid YAML: ${doc.errors[0].message}`, 422);
  const data = (doc.toJS() ?? {}) as Record<string, unknown>;
  let theme: Theme = {};
  if (data.theme !== undefined && data.theme !== null) {
    try {
      theme = validateTheme(data.theme, "site.yml");
    } catch (err) {
      throw new StudioError((err as Error).message, 422);
    }
  }
  return { raw, hash: hashText(raw), theme };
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

// Validates the theme (and its font files), then rewrites only the `theme`
// block of site.yml. Refuses if site.yml changed since the Studio loaded it.
export async function saveSiteTheme(
  contentDir: string,
  input: { baseRaw: string; theme: Theme; force?: boolean },
): Promise<{ hash: string; raw: string }> {
  const file = sitePath(contentDir);
  const current = await fs.readFile(file, "utf8").catch(() => {
    throw new StudioError("site.yml not found in the content folder", 404);
  });
  if (!input.force && hashText(current) !== hashText(input.baseRaw)) {
    throw new StudioError("This file changed outside the Studio", 409);
  }
  const cleaned = cleanTheme(input.theme);
  const theme = cleaned ? (await checkTheme(contentDir, cleaned)).valid : null;
  const base = input.force ? current : input.baseRaw;
  const next = editYaml(base, { theme });
  if (next !== current) await writeAtomic(file, next);
  return { hash: hashText(next), raw: next };
}

async function checkTheme(contentDir: string, theme: Theme) {
  try {
    const valid = validateTheme(theme, "site.yml");
    return { valid, files: await resolveThemeFonts(valid, sitePath(contentDir)) };
  } catch (err) {
    throw new StudioError((err as Error).message, 422);
  }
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

export type FontFileInfo = { path: string; face: FontFace | null };

// Every font file under assets/, with its weight and style (null when the
// file can't be read as a font).
export async function listFontFiles(contentDir: string): Promise<FontFileInfo[]> {
  const root = path.join(contentDir, "assets");
  const entries = await fs.readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  const files = entries
    .filter((e) => e.isFile() && FONT_TYPES[path.extname(e.name).toLowerCase()])
    .map((e) => path.relative(contentDir, path.join(e.parentPath, e.name)).split(path.sep).join("/"))
    .sort();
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

// A font file from assets/, for the Studio's sample and preview. Only font
// types, only inside assets/.
export async function readFontAsset(contentDir: string, rel: string): Promise<{ bytes: Buffer; type: string }> {
  const root = path.join(contentDir, "assets");
  const abs = path.resolve(contentDir, rel);
  const inside = path.relative(root, abs);
  const type = FONT_TYPES[path.extname(abs).toLowerCase()];
  if (!rel || inside.startsWith("..") || path.isAbsolute(inside) || !type) {
    throw new StudioError(`Invalid font path "${rel}"`, 400);
  }
  const bytes = await fs.readFile(abs).catch(() => {
    throw new StudioError(`Font not found: ${rel}`, 404);
  });
  return { bytes, type };
}
