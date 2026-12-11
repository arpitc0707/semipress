// cli/src/import/extract.ts
// Turns a public post's HTML into an Article: the title, date and so on from the
// page's own metadata, and the writing from the article body. A platform adapter
// (Substack first) is used when one matches; otherwise a reader-view style
// extraction. See docs/specs/2026-12-11-guided-setup-design.md.
import { parseHTML } from "linkedom";
import { Readability } from "@mozilla/readability";
import { substack } from "./adapters/substack.js";
import { ImportError, type Adapter, type Article } from "./types.js";

const ADAPTERS: Adapter[] = [substack];
const MIN_TEXT = 200;

const text = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const meta = (doc: any, key: string) =>
  text(doc.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute("content")) || undefined;

function jsonLd(doc: any): Record<string, any> {
  for (const el of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const parsed = JSON.parse(el.textContent ?? "");
      for (const item of Array.isArray(parsed) ? parsed : [parsed]) {
        if (item && /Article|BlogPosting/.test(String(item["@type"]))) return item;
      }
    } catch {
      /* ignore a malformed block */
    }
  }
  return {};
}

function isoDate(value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}

const absolute = (value: string | null, base: URL): string | null => {
  if (!value) return value;
  try {
    return new URL(value, base).toString();
  } catch {
    return value;
  }
};

// Applies to every platform: only the writing, with web addresses that work anywhere.
function cleanBody(body: any, url: URL, dropped: string[]): void {
  for (const el of [...body.querySelectorAll("iframe, embed, object, video, audio")]) {
    const src = el.getAttribute("src") ?? el.querySelector("source")?.getAttribute("src") ?? "";
    let host = "";
    try {
      host = new URL(src, url).hostname;
    } catch {
      /* no usable address */
    }
    dropped.push(`Embedded content${host ? ` (${host})` : ""}`);
    el.remove();
  }
  for (const el of body.querySelectorAll("script, style, noscript, svg, button, form, input, select, textarea, link, meta")) el.remove();
  for (const pic of body.querySelectorAll("picture")) {
    const img = pic.querySelector("img");
    if (img) pic.replaceWith(img);
    else pic.remove();
  }
  for (const img of body.querySelectorAll("img")) {
    let src = img.getAttribute("src");
    if (!src || src.startsWith("data:")) src = img.getAttribute("data-src") ?? img.getAttribute("data-lazy-src") ?? src;
    const abs = absolute(src, url);
    if (!abs || abs.startsWith("data:")) {
      img.remove();
      continue;
    }
    for (const attr of [...img.getAttributeNames()]) if (attr !== "alt") img.removeAttribute(attr);
    img.setAttribute("src", abs);
  }
  for (const a of body.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href") ?? "";
    if (/^javascript:/i.test(href)) a.removeAttribute("href");
    else if (!href.startsWith("#")) a.setAttribute("href", absolute(href, url) ?? href);
  }
  // A heading is already bold: unwrap a <strong> that is all of its content.
  for (const h of body.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    const only = h.children.length === 1 && h.children[0];
    if (only && /^(strong|b)$/i.test(only.tagName) && text(only.textContent) === text(h.textContent)) {
      only.replaceWith(...only.childNodes);
    }
  }
  // Spaces inside bold or italics ("a thing </strong>") move outside, so the Markdown stays clean.
  for (const el of [...body.querySelectorAll("strong, b, em, i")]) {
    const doc = el.ownerDocument;
    const first = el.firstChild;
    if (first?.nodeType === 3 && /^\s/.test(first.textContent)) {
      first.textContent = first.textContent.replace(/^\s+/, "");
      el.before(doc.createTextNode(" "));
    }
    const last = el.lastChild;
    if (last?.nodeType === 3 && /\s$/.test(last.textContent)) {
      last.textContent = last.textContent.replace(/\s+$/, "");
      el.after(doc.createTextNode(" "));
    }
  }
  for (const el of body.querySelectorAll("*")) {
    for (const attr of [...el.getAttributeNames()]) {
      if (!["href", "src", "alt"].includes(attr)) el.removeAttribute(attr);
    }
  }
}

export function extractArticle(html: string, pageUrl: string): Article {
  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    throw new ImportError(`"${pageUrl}" isn't a web address. Paste the full link, starting with https://`, "bad-url");
  }
  const { document } = parseHTML(html);
  const adapter = ADAPTERS.find((a) => a.matches(document, url));
  const ld = jsonLd(document);
  const dropped: string[] = [];

  let bodyEl: any = null;
  let readabilityTitle: string | undefined;
  if (adapter) {
    adapter.checkAccess?.(document);
    bodyEl = adapter.body(document);
    if (bodyEl) {
      bodyEl = bodyEl.cloneNode(true);
      adapter.tidy?.(bodyEl, url, dropped);
    }
  }
  if (!bodyEl) {
    if (ld.isAccessibleForFree === false) {
      throw new ImportError("This post looks paywalled (for paid subscribers), so only a preview can be read. Choose one of your free posts instead.", "paywalled");
    }
    const copy = parseHTML(html).document;
    const parsed = new Readability(copy as any, { keepClasses: false, charThreshold: MIN_TEXT }).parse();
    if (parsed?.content) {
      bodyEl = parseHTML(`<div id="r">${parsed.content}</div>`).document.getElementById("r");
      readabilityTitle = text(parsed.title) || undefined;
    }
  }
  if (!bodyEl || text(bodyEl.textContent).length < MIN_TEXT) {
    throw new ImportError(
      "Couldn't find the post's text on that page. It may need JavaScript to show, be behind a sign-in, or not be a single post.",
      "no-article",
    );
  }
  cleanBody(bodyEl, url, dropped);

  const title =
    text(ld.headline) || meta(document, "og:title") || readabilityTitle || text(document.querySelector("h1")?.textContent) || text(document.title);
  if (!title) throw new ImportError("Couldn't find a title on that page.", "no-article");
  const lastSegment = url.pathname.split("/").filter(Boolean).pop();
  const slug = adapter?.slug?.(url) || (lastSegment ? slugify(safeDecode(lastSegment)) : "") || slugify(title);

  const description = text(ld.description) || meta(document, "og:description") || meta(document, "description");
  const image = Array.isArray(ld.image) ? ld.image[0]?.url ?? ld.image[0] : ld.image?.url ?? ld.image;
  return {
    platform: adapter?.platform ?? "generic",
    url: url.toString(),
    title,
    subtitle: adapter?.subtitle?.(document),
    // A description that is just a greeting ("Hi there,") isn't one.
    description: description && description.length >= 20 ? description : undefined,
    date:
      isoDate(ld.datePublished) ??
      isoDate(meta(document, "article:published_time")) ??
      isoDate(document.querySelector("time[datetime]")?.getAttribute("datetime")),
    slug,
    coverImage: absolute(typeof image === "string" ? image : meta(document, "og:image") ?? null, url) ?? undefined,
    bodyHtml: bodyEl.innerHTML.trim(),
    dropped,
  };
}
