// The Theme form's state and how it maps to site.yml's `theme`. Browser-safe:
// no imports from the CLI except types.
import type { ColorKey, FontFace, FontRole, Theme } from "@semipress/cli/lib";

export const COLOR_FIELDS: { key: ColorKey; label: string; hint: string }[] = [
  { key: "text", label: "Text", hint: "Body text and headings." },
  { key: "background", label: "Background", hint: "The page background." },
  { key: "accent", label: "Accent", hint: "Links, quote borders and new diagrams." },
  { key: "muted", label: "Muted", hint: "Captions, dates and other secondary text." },
];

export const FONT_FIELDS: { role: FontRole; label: string; hint: string }[] = [
  { role: "heading", label: "Heading font", hint: "The site title, post and page titles, and headings." },
  { role: "body", label: "Body font", hint: "Post text and everything else." },
];

export type ThemeForm = {
  colors: Record<ColorKey, string>; // "" = not set (the default is used)
  fonts: Record<FontRole, { name: string; files: string[] }>;
};

export function toForm(theme: Theme): ThemeForm {
  const font = (role: FontRole) => ({ name: theme.fonts?.[role]?.name ?? "", files: [...(theme.fonts?.[role]?.files ?? [])] });
  return {
    colors: {
      text: theme.colors?.text ?? "",
      background: theme.colors?.background ?? "",
      accent: theme.colors?.accent ?? "",
      muted: theme.colors?.muted ?? "",
    },
    fonts: { heading: font("heading"), body: font("body") },
  };
}

// The theme to save: only what is set. Colours are trimmed and lower-cased.
export function fromForm(form: ThemeForm): Theme {
  const theme: Theme = {};
  const colors = Object.fromEntries(
    Object.entries(form.colors)
      .map(([k, v]) => [k, v.trim().toLowerCase()])
      .filter(([, v]) => v),
  );
  if (Object.keys(colors).length) theme.colors = colors;
  const fonts = Object.fromEntries(
    Object.entries(form.fonts)
      .filter(([, f]) => f.name.trim() || f.files.length)
      .map(([role, f]) => [role, { name: f.name.trim(), files: f.files }]),
  );
  if (Object.keys(fonts).length) theme.fonts = fonts;
  return theme;
}

export const sameTheme = (a: Theme, b: Theme) => JSON.stringify(a) === JSON.stringify(b);

export const HEX6_RE = /^#[0-9a-fA-F]{6}$/;

// "#abc" → "#aabbcc", for the browser's colour picker (it takes only 6 digits).
export function toHex6(color: string): string | null {
  if (HEX6_RE.test(color)) return color.toLowerCase();
  const m = color.match(/^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/);
  return m ? `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toLowerCase() : null;
}

export function describeFace(face: FontFace | null): string {
  if (!face) return "not a readable font";
  const weight = Array.isArray(face.weight) ? `weights ${face.weight[0]}–${face.weight[1]}` : `weight ${face.weight}`;
  return `${weight}, ${face.style}`;
}

// True when the chosen files include no upright bold (weight 600 or more).
export function missingBold(faces: (FontFace | null)[]): boolean {
  const known = faces.filter((f): f is FontFace => !!f);
  if (known.length === 0) return false;
  return !known.some((f) => f.style === "normal" && (Array.isArray(f.weight) ? f.weight[1] >= 600 : f.weight >= 600));
}
