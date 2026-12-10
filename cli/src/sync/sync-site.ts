// cli/src/sync/sync-site.ts
import fs from "node:fs/promises";
import path from "node:path";
import yaml from "js-yaml";
import { ID_RE } from "@semipress/extension-api";
import { parseBody } from "../content/parse-markdown.js";
import { renderHtml } from "../content/render-html.js";
import { getSql, getStorageClient } from "../db.js";
import { NetworkError, ValidationError } from "../errors.js";
import { sha256, type SyncAction } from "./shared.js";
import { FONT_TYPES, resolveThemeFonts, themeCss, themeValues, validateTheme, type Theme } from "../theme.js";

type NavItem = { label: string; href: string };

const IMAGE_KEYS = ["logo", "icon", "favicon", "watermark", "social"] as const;
type ImageKey = (typeof IMAGE_KEYS)[number];
// Images the web app displays; they are uploaded to Storage. The watermark is
// only read locally by the diagram renderer, so it is never uploaded.
const UPLOADED_IMAGE_KEYS = ["logo", "icon", "favicon", "social"] as const;

const IMAGE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};
// sharp (the watermark compositor) cannot take an .ico.
const WATERMARK_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);
// Link previews (LinkedIn, X, Slack, iMessage) don't all show SVG or WebP.
const SOCIAL_EXTENSIONS = new Set([".png", ".jpg", ".jpeg"]);

const SITE_ASSETS_BUCKET = "site-assets";

type SiteYml = {
  site_title: string;
  hero: { headline: string; subheadline?: string };
  nav?: NavItem[];
  creator_bio?: string;
  bio?: string; // the old name of creator_bio, still accepted
  footer?: { copyright?: string; links?: NavItem[] };
  description?: string;
  author?: string;
  home_label?: string;
  subscribe_url?: string;
  site_url?: string;
  previous_site_url?: string;
  email?: { from?: string; reply_to?: string };
  empty_state?: string;
  images?: Partial<Record<ImageKey, string>>;
  theme?: Theme;
  extensions?: Record<string, { folder?: string; settings?: unknown } | null>;
};

// An http(s) address with no path, query or fragment beyond a trailing "/".
export function isSiteUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.pathname === "/" && !url.search && !url.hash && !url.username;
  } catch {
    return false;
  }
}

const ADDRESS_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
export const isEmailAddress = (value: string) => ADDRESS_RE.test(value.trim());
// "address" or "Display Name <address>", with exactly one <...>.
export function isFromAddress(value: string): boolean {
  const m = value.trim().match(/^(.*?)\s*<([^<>]+)>$/);
  if (!m) return isEmailAddress(value);
  const name = m[1].trim();
  const quoted = name.length >= 2 && name.startsWith('"') && name.endsWith('"') && !name.slice(1, -1).includes('"');
  if (!quoted && /[,;:@"()<>]/.test(name)) return false;
  if (quoted && /[<>]/.test(name)) return false;
  return isEmailAddress(m[2]);
}

const isMapping = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

const isNavItems = (value: unknown): value is NavItem[] =>
  Array.isArray(value) &&
  value.every((item) => typeof item?.label === "string" && typeof item?.href === "string");

// Checked before the hash/dry-run short-circuits so a malformed site.yml
// fails loudly even on a dry run, instead of surfacing as a raw TypeError
// (or a Postgres UNDEFINED_VALUE error) mid-sync.
export function parseSiteYml(raw: string, filePath: string): SiteYml {
  const data = yaml.load(raw) as Partial<SiteYml> | null;
  const invalid = (what: string) => new ValidationError(`Invalid ${what} in ${filePath}`);
  if (!data || typeof data !== "object") throw invalid("site.yml (expected a YAML mapping)");
  if (typeof data.site_title !== "string" || !data.site_title) throw invalid('"site_title" (required string)');
  if (typeof data.hero?.headline !== "string") throw invalid('"hero.headline" (required string)');
  if (data.hero.subheadline !== undefined && data.hero.subheadline !== null && typeof data.hero.subheadline !== "string") {
    throw invalid('"hero.subheadline" (string)');
  }
  for (const key of ["creator_bio", "bio"] as const) {
    if (data[key] !== undefined && data[key] !== null && typeof data[key] !== "string") throw invalid(`"${key}" (string)`);
  }
  if (typeof data.creator_bio === "string" && typeof data.bio === "string") {
    throw invalid('"bio" (renamed to "creator_bio"; keep only "creator_bio")');
  }
  if (data.nav !== undefined && data.nav !== null && !isNavItems(data.nav)) throw invalid('"nav" (list of { label, href })');
  if (data.footer !== undefined) {
    const { footer } = data;
    if (!footer || typeof footer !== "object" || Array.isArray(footer)) {
      throw invalid('"footer" (expected a mapping with optional copyright and links)');
    }
    if (footer.copyright !== undefined && typeof footer.copyright !== "string") {
      throw invalid('"footer.copyright" (string)');
    }
    if (footer.links !== undefined && !isNavItems(footer.links)) {
      throw invalid('"footer.links" (list of { label, href })');
    }
  }
  for (const key of ["description", "author", "home_label", "subscribe_url", "empty_state", "site_url", "previous_site_url"] as const) {
    if (data[key] !== undefined && typeof data[key] !== "string") throw invalid(`"${key}" (string)`);
  }
  if (data.site_url !== undefined && !isSiteUrl(data.site_url)) {
    throw invalid('"site_url" (the site\'s address, such as "https://example.com", with no path)');
  }
  if (data.previous_site_url !== undefined && !isSiteUrl(data.previous_site_url)) {
    throw invalid('"previous_site_url" (your previous site\'s address, such as "https://you.substack.com", with no path)');
  }
  if (data.email !== undefined) {
    if (!isMapping(data.email)) throw invalid('"email" (mapping with "from" and optional "reply_to")');
    const { from, reply_to } = data.email as { from?: unknown; reply_to?: unknown };
    if (typeof from !== "string" || !isFromAddress(from)) {
      throw invalid('"email.from" (the sender, such as "Your Publication <hello@example.com>"; put the name in double quotes if it contains a comma)');
    }
    if (reply_to !== undefined && (typeof reply_to !== "string" || !isEmailAddress(reply_to))) {
      throw invalid('"email.reply_to" (one email address, such as "you@example.com")');
    }
  }
  if (data.images !== undefined) {
    const { images } = data;
    if (!images || typeof images !== "object" || Array.isArray(images)) {
      throw invalid(`"images" (mapping of ${IMAGE_KEYS.join(", ")} to file paths)`);
    }
    for (const [key, value] of Object.entries(images)) {
      if (!(IMAGE_KEYS as readonly string[]).includes(key)) {
        throw invalid(`"images.${key}" (unknown image; expected one of ${IMAGE_KEYS.join(", ")})`);
      }
      if (typeof value !== "string" || !value) throw invalid(`"images.${key}" (file path string)`);
    }
  }
  if (data.extensions !== undefined && data.extensions !== null) {
    const { extensions } = data;
    if (typeof extensions !== "object" || Array.isArray(extensions)) {
      throw invalid('"extensions" (a mapping of extension ids to their settings)');
    }
    for (const [id, entry] of Object.entries(extensions)) {
      if (!ID_RE.test(id)) throw invalid(`"extensions.${id}" (extension ids are lowercase letters, digits and hyphens)`);
      if (entry === null) continue;
      if (typeof entry !== "object" || Array.isArray(entry)) throw invalid(`"extensions.${id}" (a mapping with optional folder and settings)`);
      if (entry.folder !== undefined && typeof entry.folder !== "string") throw invalid(`"extensions.${id}.folder" (a folder path)`);
    }
  }
  if (data.theme !== undefined) data.theme = validateTheme(data.theme, filePath);
  return data as SiteYml;
}

// Resolves each image in site.yml to an absolute path inside the content
// folder (the folder holding site.yml) and checks the file exists and has a
// supported type. Runs before the hash/dry-run short-circuits so a typo in an
// image path fails on a dry run too.
export async function resolveSiteImages(
  data: SiteYml,
  siteFile: string,
): Promise<Partial<Record<ImageKey, { absPath: string; bytes: Buffer; ext: string }>>> {
  const contentDir = path.dirname(path.resolve(siteFile));
  const out: Partial<Record<ImageKey, { absPath: string; bytes: Buffer; ext: string }>> = {};
  for (const key of IMAGE_KEYS) {
    const rel = data.images?.[key];
    if (!rel) continue;
    const absPath = path.resolve(contentDir, rel);
    if (path.relative(contentDir, absPath).startsWith("..") || path.isAbsolute(path.relative(contentDir, absPath))) {
      throw new ValidationError(`Invalid "images.${key}" in ${siteFile}: "${rel}" must be inside the content folder`);
    }
    const ext = path.extname(absPath).toLowerCase();
    const allowed =
      key === "watermark" ? WATERMARK_EXTENSIONS : key === "social" ? SOCIAL_EXTENSIONS : new Set(Object.keys(IMAGE_TYPES));
    if (!allowed.has(ext)) {
      throw new ValidationError(
        `Invalid "images.${key}" in ${siteFile}: "${rel}" must be one of ${[...allowed].join(", ")}`,
      );
    }
    let bytes: Buffer;
    try {
      bytes = await fs.readFile(absPath);
    } catch {
      throw new ValidationError(`Invalid "images.${key}" in ${siteFile}: file not found at "${rel}"`);
    }
    out[key] = { absPath, bytes, ext };
  }
  return out;
}

// Where the diagram renderer should read the watermark from, or null when
// site.yml has none (diagrams are then rendered without a watermark).
export async function getWatermark(siteFile: string): Promise<{ absPath: string; bytes: Buffer } | null> {
  const data = parseSiteYml(await fs.readFile(siteFile, "utf8"), siteFile);
  const images = await resolveSiteImages(data, siteFile);
  return images.watermark ? { absPath: images.watermark.absPath, bytes: images.watermark.bytes } : null;
}

export async function syncSite(
  filePath: string,
  opts: { dryRun?: boolean } = {},
): Promise<{ action: SyncAction; slug: string }> {
  const raw = await fs.readFile(filePath, "utf8");
  const data = parseSiteYml(raw, filePath);
  const images = await resolveSiteImages(data, filePath);
  const fonts = data.theme ? await resolveThemeFonts(data.theme, filePath) : [];
  // The hash covers site.yml and the bytes of every uploaded image and font
  // file, so editing only a logo or a font still re-syncs. The watermark is not stored here; it is folded
  // into each diagram's hash instead (see sync-post.ts).
  const contentHash = sha256(
    [
      raw,
      ...UPLOADED_IMAGE_KEYS.map((key) => `${key}:${images[key] ? sha256(images[key]!.bytes) : ""}`),
      ...fonts.map((font) => `font:${font.rel}:${sha256(font.bytes)}`),
    ].join("\u0000"),
  );
  const sql = getSql();

  const [existing] = await sql`select content_hash from site_setting where id = 1`;
  if (existing && existing.content_hash === contentHash) {
    return { action: "unchanged", slug: "site" };
  }

  if (opts.dryRun) {
    return { action: "would-sync", slug: "site" };
  }

  // hero.subheadline, nav and creator_bio are optional; their columns store an
  // empty value. `bio` is creator_bio's old name.
  const bio = data.creator_bio ?? data.bio ?? "";
  const subheadline = data.hero.subheadline ?? "";
  const nav = data.nav ?? [];
  const tree = parseBody(bio);
  const bioHtml = renderHtml(tree, new Map());

  // Uploaded under a content-hashed name so a changed image gets a new URL
  // and browsers/CDNs never serve a stale one.
  const imageUrls: Record<(typeof UPLOADED_IMAGE_KEYS)[number], string | null> = {
    logo: null,
    icon: null,
    favicon: null,
    social: null,
  };
  const storage = getStorageClient();
  for (const key of UPLOADED_IMAGE_KEYS) {
    const image = images[key];
    if (!image) continue;
    const storagePath = `${key}-${sha256(image.bytes).slice(0, 8)}${image.ext}`;
    const { error } = await storage.storage
      .from(SITE_ASSETS_BUCKET)
      .upload(storagePath, image.bytes, { contentType: IMAGE_TYPES[image.ext], upsert: true });
    if (error) throw new NetworkError(`failed to upload ${key} image: ${error.message}`);
    imageUrls[key] = storage.storage.from(SITE_ASSETS_BUCKET).getPublicUrl(storagePath).data.publicUrl;
  }

  // Font files are uploaded the same way; the theme CSS points at their URLs.
  const fontUrls = new Map<string, string>();
  for (const font of fonts) {
    const storagePath = `font-${sha256(font.bytes).slice(0, 8)}${font.ext}`;
    if (!fontUrls.has(font.rel)) {
      const { error } = await storage.storage
        .from(SITE_ASSETS_BUCKET)
        .upload(storagePath, font.bytes, { contentType: FONT_TYPES[font.ext], upsert: true });
      if (error) throw new NetworkError(`failed to upload font ${font.rel}: ${error.message}`);
      fontUrls.set(font.rel, storage.storage.from(SITE_ASSETS_BUCKET).getPublicUrl(storagePath).data.publicUrl);
    }
  }
  const css = data.theme ? themeCss(data.theme, fonts, (file) => fontUrls.get(file.rel)!) : "";

  await sql`
    insert into site_setting (
      id, site_title, hero_headline, hero_subheadline, nav, footer, creator_bio_md, creator_bio_html,
      description, author, home_label, subscribe_url, previous_site_url, site_url, empty_state, logo_url, icon_url, favicon_url, social_image_url,
      theme_css, email_from, email_reply_to, theme_values, content_hash
    )
    values (
      1, ${data.site_title}, ${data.hero.headline}, ${subheadline}, ${sql.json(nav)}, ${sql.json(data.footer ?? {})}, ${bio}, ${bioHtml},
      ${data.description ?? null}, ${data.author ?? null}, ${data.home_label ?? null}, ${data.subscribe_url ?? null}, ${data.previous_site_url ?? null}, ${data.site_url?.replace(/\/$/, "") ?? null}, ${data.empty_state ?? null},
      ${imageUrls.logo}, ${imageUrls.icon}, ${imageUrls.favicon}, ${imageUrls.social},
      ${css || null}, ${data.email?.from?.trim() ?? null}, ${data.email?.reply_to?.trim() ?? null}, ${sql.json(themeValues(data.theme))}, ${contentHash}
    )
    on conflict (id) do update set
      site_title = excluded.site_title,
      hero_headline = excluded.hero_headline, hero_subheadline = excluded.hero_subheadline,
      nav = excluded.nav, footer = excluded.footer,
      creator_bio_md = excluded.creator_bio_md, creator_bio_html = excluded.creator_bio_html,
      description = excluded.description, author = excluded.author, home_label = excluded.home_label,
      subscribe_url = excluded.subscribe_url, previous_site_url = excluded.previous_site_url, site_url = excluded.site_url, empty_state = excluded.empty_state,
      logo_url = excluded.logo_url, icon_url = excluded.icon_url, favicon_url = excluded.favicon_url, social_image_url = excluded.social_image_url,
      theme_css = excluded.theme_css, email_from = excluded.email_from, email_reply_to = excluded.email_reply_to, theme_values = excluded.theme_values,
      content_hash = excluded.content_hash, updated_at = now()
  `;

  return { action: "synced", slug: "site" };
}
