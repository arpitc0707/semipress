// cli/src/theme.ts
// The `theme` section of site.yml: a heading font, a body font and four
// colours. Validated here, turned into CSS here, and shared by the sync (which
// stores the CSS for the public site) and the Studio (which uses it for its
// sample and preview), so both always produce the same styles.
import fs from "node:fs/promises";
import path from "node:path";
import * as fontkit from "fontkit";
import { ValidationError } from "./errors.js";

export const FONT_ROLES = ["heading", "body"] as const;
export type FontRole = (typeof FONT_ROLES)[number];

export const COLOR_KEYS = ["text", "background", "accent", "muted"] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];

export type ThemeFont = { name: string; files: string[] };
export type Theme = {
  fonts?: Partial<Record<FontRole, ThemeFont>>;
  colors?: Partial<Record<ColorKey, string>>;
};

// Today's look, used for anything the theme leaves out. The site and the
// Studio already ship these, so they are only needed for display and checks.
export const DEFAULT_COLORS: Record<ColorKey, string> = {
  text: "#1a1a1a",
  background: "#fdfcfa",
  accent: "#00576c",
  muted: "#6b6b6b",
};
export const DEFAULT_FONT_NAMES: Record<FontRole, string> = { heading: "Source Serif 4", body: "Inter" };

export const FONT_TYPES: Record<string, string> = {
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};
const FONT_FORMATS: Record<string, string> = {
  ".woff2": "woff2",
  ".woff": "woff",
  ".ttf": "truetype",
  ".otf": "opentype",
};

const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
// Font names go into CSS inside quotes, so only plain characters are allowed.
const FONT_NAME_RE = /^[\p{L}\p{N} ._-]+$/u;

const isMapping = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

// Checks the shape and values of `theme`. File existence and contents are
// checked separately by resolveThemeFonts, which needs the content folder.
export function validateTheme(value: unknown, filePath: string): Theme {
  const invalid = (what: string) => new ValidationError(`Invalid ${what} in ${filePath}`);
  if (!isMapping(value)) throw invalid('"theme" (expected a mapping with optional fonts and colors)');
  for (const key of Object.keys(value)) {
    if (key !== "fonts" && key !== "colors") throw invalid(`"theme.${key}" (unknown key; expected fonts or colors)`);
  }
  const theme: Theme = {};
  if (value.colors !== undefined) {
    if (!isMapping(value.colors)) throw invalid(`"theme.colors" (mapping of ${COLOR_KEYS.join(", ")} to hex colours)`);
    theme.colors = {};
    for (const [key, color] of Object.entries(value.colors)) {
      if (!(COLOR_KEYS as readonly string[]).includes(key)) {
        throw invalid(`"theme.colors.${key}" (unknown colour; expected one of ${COLOR_KEYS.join(", ")})`);
      }
      if (typeof color !== "string" || !HEX_RE.test(color)) {
        throw invalid(`"theme.colors.${key}" (hex colour such as "#2f6e57")`);
      }
      theme.colors[key as ColorKey] = color.toLowerCase();
    }
  }
  if (value.fonts !== undefined) {
    if (!isMapping(value.fonts)) throw invalid(`"theme.fonts" (mapping of ${FONT_ROLES.join(", ")} to fonts)`);
    theme.fonts = {};
    for (const [role, font] of Object.entries(value.fonts)) {
      const field = `theme.fonts.${role}`;
      if (!(FONT_ROLES as readonly string[]).includes(role)) {
        throw invalid(`"${field}" (unknown font; expected one of ${FONT_ROLES.join(", ")})`);
      }
      if (!isMapping(font)) throw invalid(`"${field}" (expected a mapping with name and files)`);
      if (typeof font.name !== "string" || !FONT_NAME_RE.test(font.name.trim())) {
        throw invalid(`"${field}.name" (font name: letters, digits, spaces, dots, hyphens, underscores)`);
      }
      if (!Array.isArray(font.files) || font.files.length === 0 || !font.files.every((f) => typeof f === "string" && f)) {
        throw invalid(`"${field}.files" (list of font file paths)`);
      }
      for (const key of Object.keys(font)) {
        if (key !== "name" && key !== "files") throw invalid(`"${field}.${key}" (unknown key; expected name or files)`);
      }
      theme.fonts[role as FontRole] = { name: font.name.trim(), files: font.files as string[] };
    }
  }
  return theme;
}

export type FontFace = { weight: number | [number, number]; style: "normal" | "italic" };

// Reads a font file's weight (a range for a variable font) and style.
export function readFontFile(bytes: Buffer): FontFace {
  let font: fontkit.Font;
  try {
    const created = fontkit.create(bytes);
    if (!("unitsPerEm" in created)) throw new Error("font collection");
    font = created as fontkit.Font;
  } catch {
    throw new Error("not a readable font file");
  }
  const os2 = (font as unknown as { "OS/2"?: { usWeightClass?: number; fsSelection?: { italic?: boolean } } })["OS/2"];
  const axis = font.variationAxes?.wght;
  const weight: FontFace["weight"] = axis ? [axis.min, axis.max] : os2?.usWeightClass ?? 400;
  const italic = !!os2?.fsSelection?.italic || (font.italicAngle ?? 0) !== 0;
  return { weight, style: italic ? "italic" : "normal" };
}

export type ResolvedFontFile = {
  role: FontRole;
  name: string;
  rel: string; // path as written in site.yml
  absPath: string;
  bytes: Buffer;
  ext: string;
  face: FontFace;
};

// Resolves every font file to a file inside the content folder, checks its
// type, and reads its weight and style. Throws a ValidationError naming the
// field on any problem.
export async function resolveThemeFonts(theme: Theme, siteFile: string): Promise<ResolvedFontFile[]> {
  const contentDir = path.dirname(path.resolve(siteFile));
  const out: ResolvedFontFile[] = [];
  for (const role of FONT_ROLES) {
    const font = theme.fonts?.[role];
    if (!font) continue;
    for (const rel of font.files) {
      const fail = (why: string) => new ValidationError(`Invalid "theme.fonts.${role}.files" in ${siteFile}: "${rel}" ${why}`);
      const absPath = path.resolve(contentDir, rel);
      const inside = path.relative(contentDir, absPath);
      if (inside.startsWith("..") || path.isAbsolute(inside)) throw fail("must be inside the content folder");
      const ext = path.extname(absPath).toLowerCase();
      if (!FONT_TYPES[ext]) throw fail(`must be one of ${Object.keys(FONT_TYPES).join(", ")}`);
      let bytes: Buffer;
      try {
        bytes = await fs.readFile(absPath);
      } catch {
        throw fail("was not found");
      }
      let face: FontFace;
      try {
        face = readFontFile(bytes);
      } catch {
        throw fail("is not a readable font file");
      }
      out.push({ role, name: font.name, rel, absPath, bytes, ext, face });
    }
  }
  return out;
}

// The font stacks: the theme's font first, then the font the site ships
// (loaded by next/font as --font-source-serif / --font-inter), then system
// fonts, so a font that fails to load falls back cleanly.
const STACK_TAIL: Record<FontRole, string> = {
  heading: "var(--font-source-serif), Georgia, serif",
  body: "var(--font-inter), system-ui, sans-serif",
};
const STACK_VAR: Record<FontRole, string> = { heading: "--font-serif", body: "--font-sans" };
const COLOR_VAR: Record<ColorKey, string> = {
  text: "--color-ink",
  background: "--color-paper",
  accent: "--color-accent",
  muted: "--color-muted",
};

// Builds the CSS for a theme: colour and font variables plus one @font-face per
// file. `fontUrl` maps a font file to the URL it is served from (Storage on
// the public site, a local route in the Studio). Returns "" for an empty theme.
// Only validated values reach the output, so site.yml can't inject CSS.
export function themeCss(
  theme: Theme,
  files: Pick<ResolvedFontFile, "role" | "rel" | "ext" | "face">[],
  fontUrl: (file: Pick<ResolvedFontFile, "role" | "rel" | "ext">) => string,
): string {
  const vars: string[] = [];
  const prose: string[] = [];
  for (const key of COLOR_KEYS) {
    const color = theme.colors?.[key];
    if (!color) continue;
    vars.push(`${COLOR_VAR[key]}:${color}`);
  }
  // Post and page bodies use the typography plugin's own grey palette; point
  // it at the theme's colours when they are set.
  if (theme.colors?.text) {
    for (const v of ["body", "headings", "lead", "bold", "links", "quotes", "code", "th-borders"]) {
      prose.push(`--tw-prose-${v}:var(--color-ink)`);
    }
  }
  if (theme.colors?.muted) {
    for (const v of ["captions", "counters", "bullets"]) prose.push(`--tw-prose-${v}:var(--color-muted)`);
  }
  const faces: string[] = [];
  for (const role of FONT_ROLES) {
    const font = theme.fonts?.[role];
    if (!font) continue;
    vars.push(`${STACK_VAR[role]}:"${font.name}", ${STACK_TAIL[role]}`);
    for (const file of files.filter((f) => f.role === role)) {
      const url = fontUrl(file).replace(/["\\\n]/g, encodeURIComponent);
      const weight = Array.isArray(file.face.weight) ? file.face.weight.join(" ") : String(file.face.weight);
      faces.push(
        `@font-face{font-family:"${font.name}";src:url("${url}") format("${FONT_FORMATS[file.ext]}");` +
          `font-weight:${weight};font-style:${file.face.style};font-display:swap}`,
      );
    }
  }
  const blocks: string[] = [];
  if (vars.length) blocks.push(`:root{${vars.join(";")}}`);
  if (prose.length) blocks.push(`.prose{${prose.join(";")}}`);
  return [...blocks, ...faces].join("\n");
}

// WCAG contrast ratio between two hex colours (1 to 21).
export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const h = hex.length === 4 ? hex.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3") : hex;
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(h.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// The theme as plain values with defaults filled in, for places that can't use
// the CSS (the email layout). Same shape as @semipress/mail's MailTheme.
export function themeValues(theme: Theme | undefined): { fonts: Record<FontRole, string>; colors: Record<ColorKey, string> } {
  return {
    fonts: { heading: theme?.fonts?.heading?.name ?? DEFAULT_FONT_NAMES.heading, body: theme?.fonts?.body?.name ?? DEFAULT_FONT_NAMES.body },
    colors: { ...DEFAULT_COLORS, ...(theme?.colors ?? {}) },
  };
}
