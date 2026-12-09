// The Site tab's live preview: a small mock of the navbar, the top of the
// homepage, a post byline and the footer, using the same classes as web/ so
// the site's CSS and theme style it. Each element carries the site.yml field
// it shows (data-field), so the focused field can be highlighted.
// Browser-safe and pure, so it can be tested.
import { assetUrl } from "./asset-url";
import { getPath, type SiteLink } from "./site-form";

const esc = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const str = (data: Record<string, unknown>, name: string) => {
  const v = getPath(data, name);
  return typeof v === "string" ? v.trim() : "";
};
const links = (data: Record<string, unknown>, name: string) => {
  const v = getPath(data, name);
  return Array.isArray(v) ? (v as SiteLink[]).filter((l) => l && (l.label || l.href)) : [];
};

// Fields that never appear on a page, and where they're used instead.
export const OFF_PAGE_FIELDS: Record<string, string> = {
  site_url: "Not shown on the page: it's your site's address, used for links in newsletter copies, link previews, the RSS feed and the sitemap.",
  previous_site_url: "Not shown on the page: addresses this site doesn't have go there.",
  description: "Not shown on the page: search engines and link previews (Slack, LinkedIn, X) show it under your site's title.",
  "images.favicon": "Not shown on the page: it's the icon in the browser tab.",
  "images.watermark": "Not shown on the page: it's stamped in the bottom-right corner of every diagram.",
  "images.social": "Not shown on the page: it's the picture in link previews when someone shares your site.",
};

export function sitePreviewHtml(data: Record<string, unknown>, creatorBioHtml: string, year = new Date().getFullYear()): string {
  const title = str(data, "site_title");
  const logo = str(data, "images.logo");
  const icon = str(data, "images.icon");
  const home = str(data, "home_label") || "Home";
  const nav = links(data, "nav");
  const headline = str(data, "hero.headline");
  const description = str(data, "hero.subheadline");
  const subscribe = str(data, "subscribe_url");
  const author = str(data, "author");
  const empty = str(data, "empty_state") || "No posts published yet.";
  const copyright = str(data, "footer.copyright");
  const footerLinks = links(data, "footer.links");

  const brand = logo
    ? `<img data-field="images.logo" src="${esc(assetUrl(logo))}" alt="${esc(title)}" class="h-8 w-auto">`
    : `<span data-field="site_title" class="font-serif text-2xl font-bold">${esc(title) || "Site title"}</span>`;
  const iconHtml = icon
    ? `<img data-field="images.icon" src="${esc(assetUrl(icon))}" alt="" class="h-8 w-8 rounded">`
    : `<span class="h-8 w-8"></span>`;

  return [
    `<header class="w-full px-4 pt-5 text-center">`,
    `<div class="grid grid-cols-[2rem_1fr_2rem] items-center">${iconHtml}<span class="justify-self-center">${brand}</span><span></span></div>`,
    `<div class="mt-3"><span class="block h-px w-full bg-muted/20"></span>`,
    `<nav class="flex flex-wrap justify-center gap-6 py-2 text-sm font-semibold">`,
    `<span data-field="home_label">${esc(home)}</span>`,
    nav.length ? `<span data-field="nav" class="flex gap-6">${nav.map((l) => `<span>${esc(l.label)}</span>`).join("")}</span>` : "",
    `</nav><span class="block h-px w-full bg-muted/20"></span></div></header>`,
    `<main class="mx-auto max-w-[720px] px-4 py-6">`,
    `<div class="mx-auto max-w-2xl px-4 py-4 text-center">`,
    `<h1 data-field="hero.headline" class="font-serif text-3xl font-bold">${esc(headline) || "Headline"}</h1>`,
    description ? `<p data-field="hero.subheadline" class="mt-3 text-lg text-ink/80">${esc(description)}</p>` : "",
    creatorBioHtml.trim()
      ? `<div data-field="creator_bio" class="prose prose-sm mx-auto mt-3 max-w-none text-muted prose-a:text-accent">${creatorBioHtml}</div>`
      : "",
    `</div>`,
    subscribe
      ? `<div data-field="subscribe_url" class="mx-auto mt-4 flex max-w-md gap-3"><span class="w-full rounded-md border border-muted/30 bg-paper px-4 py-2 text-left text-sm text-muted">you@example.com</span><span class="shrink-0 rounded-md bg-ink px-5 py-2 text-sm font-semibold text-paper">Subscribe</span></div>`
      : "",
    `<div class="mt-8 border-t border-muted/20 pt-6">`,
    `<p class="font-serif text-xl font-semibold">A post title</p>`,
    `<p class="mt-1 text-sm text-muted"><span data-field="author">${esc(author)}</span>${author ? " · " : ""}Dec 7, ${year}</p>`,
    `<p data-field="empty_state" class="mt-6 text-sm italic text-muted">${esc(empty)} <span class="not-italic opacity-70">(shown when a list is empty)</span></p>`,
    `</div></main>`,
    copyright || footerLinks.length
      ? `<footer class="mt-6 border-t border-muted/20 px-4 py-6 text-center text-sm text-muted">` +
        (footerLinks.length
          ? `<nav data-field="footer.links" class="flex flex-wrap justify-center gap-x-6 gap-y-2">${footerLinks.map((l) => `<span>${esc(l.label)}</span>`).join("")}</nav>`
          : "") +
        (copyright ? `<p data-field="footer.copyright" class="${footerLinks.length ? "mt-4" : ""}">© ${year} ${esc(copyright)}</p>` : "") +
        `</footer>`
      : "",
  ].join("");
}

// CSS that outlines the element showing the focused field.
export const highlightCss = (field: string | null) =>
  field ? `[data-field="${field.replace(/[^a-z_.]/g, "")}"]{outline:2px solid var(--color-accent);outline-offset:4px;border-radius:2px}` : "";
