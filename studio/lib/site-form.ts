// The Site tab's form: which site.yml fields sit in which section, and how
// the form's values become changes to top-level keys. Browser-safe.
import type { Theme } from "@semipress/cli/lib";
import { diffFrontmatter, type FrontmatterChanges } from "./diff";

export type SiteLink = { label: string; href: string };

type Section = { title: string; fields: string[] };

// Field names are schema names (cli/src/schema.ts); labels and hints come from
// the schema. Theme is its own section, after these.
export const SITE_SECTIONS: Section[] = [
  { title: "General", fields: ["site_title", "site_url", "previous_site_url", "author", "home_label", "empty_state"] },
  { title: "Search and sharing", fields: ["description", "images.social"] },
  { title: "Homepage", fields: ["hero.headline", "hero.subheadline", "creator_bio"] },
  { title: "Navigation", fields: ["nav"] },
  { title: "Footer", fields: ["footer.copyright", "footer.links"] },
  { title: "Newsletter", fields: ["subscribe_url"] },
  { title: "Email", fields: ["email.from", "email.reply_to"] },
  { title: "Images", fields: ["images.logo", "images.icon", "images.favicon", "images.watermark"] },
];

export const LINK_FIELDS = new Set(["nav", "footer.links"]);
export const TEXTAREA_FIELDS = new Set(["creator_bio"]);
export const IMAGE_FIELDS = new Set(["images.logo", "images.icon", "images.favicon", "images.watermark", "images.social"]);

export function getPath(data: Record<string, unknown>, name: string): unknown {
  return name.split(".").reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), data);
}

// Sets a dotted path, copying the objects along it.
export function setPath(data: Record<string, unknown>, name: string, value: unknown): Record<string, unknown> {
  const [head, ...rest] = name.split(".");
  if (rest.length === 0) return { ...data, [head]: value };
  const child = data[head] && typeof data[head] === "object" && !Array.isArray(data[head]) ? (data[head] as Record<string, unknown>) : {};
  return { ...data, [head]: setPath(child, rest.join("."), value) };
}

const isBlank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

// Drops blank values inside a mapping; a mapping left empty becomes undefined.
function cleanMap(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const out = Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => [k, k === "links" ? cleanLinks(v) : v])
      .filter(([, v]) => !isBlank(v)),
  );
  return Object.keys(out).length ? out : undefined;
}

// Drops rows with neither a label nor an address.
function cleanLinks(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const rows = value.filter((row) => !(row && typeof row === "object" && !String(row.label ?? "").trim() && !String(row.href ?? "").trim()));
  return rows.length ? rows : undefined;
}

// The site data as it would be saved: blank fields and empty sections removed.
export function normalizeSite(data: Record<string, unknown>, theme: Theme): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === "theme") continue;
    const cleaned = key === "nav" ? cleanLinks(value) : ["hero", "footer", "images", "email"].includes(key) ? cleanMap(value) : value;
    if (!isBlank(cleaned)) out[key] = cleaned;
  }
  if (Object.keys(theme).length) out.theme = theme;
  return out;
}

// site.yml as the form shows it: the old `bio` key appears as creator_bio.
export function fromFile(data: Record<string, unknown>): Record<string, unknown> {
  if (!("bio" in data) || "creator_bio" in data) return data;
  const { bio, ...rest } = data;
  return { ...rest, creator_bio: bio };
}

// Top-level keys to rewrite in site.yml (null removes a key). `before` is the
// file as loaded; `after` is the form. Editing the creator bio of a file that
// still says `bio` renames the key.
export function siteChanges(
  before: { data: Record<string, unknown>; theme: Theme },
  after: { data: Record<string, unknown>; theme: Theme },
): FrontmatterChanges {
  const changes = diffFrontmatter(normalizeSite(fromFile(before.data), before.theme), normalizeSite(after.data, after.theme));
  if ("creator_bio" in changes && "bio" in before.data && !("creator_bio" in before.data)) changes.bio = null;
  return changes;
}

// Image files a field accepts: the watermark can't be an .ico, and link
// previews only reliably show PNG and JPG.
export const imageChoices = (field: string, files: string[]) =>
  field === "images.watermark"
    ? files.filter((f) => !f.toLowerCase().endsWith(".ico"))
    : field === "images.social"
      ? files.filter((f) => /\.(png|jpe?g)$/i.test(f))
      : files;
