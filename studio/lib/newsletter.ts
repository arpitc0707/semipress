// "Copy for the newsletter": the email version of a saved post, plus the
// warnings the author should see before pasting it into Substack (or another
// provider's editor).
import path from "node:path";
import {
  collectLocalImages,
  listDiagrams,
  loadDirectiveRuntime,
  loadPostImages,
  parseBody,
  postImageUrl,
  renderEmailHtml,
  rewriteImageMarkdown,
  type EmailDiagram,
} from "@semipress/cli/lib";
import { splitPost } from "./frontmatter-edit";
import { readPost } from "./posts";
import { readSite } from "./site-file";
import { StudioError } from "./errors";

export type NewsletterMode = "teaser" | "full";

export type Newsletter = {
  title: string;
  subtitle: string;
  html: string;
  diagrams: EmailDiagram[];
  diagram: string | null; // the diagram the teaser shows
  siteUrl: string | null;
  warnings: string[];
};

// Where `semi publish` uploads a diagram's PNG (see cli/src/sync/sync-post.ts).
export function diagramPngUrl(supabaseUrl: string, src: string): string {
  const storagePath = `${src.replace(/^diagrams\//, "")}.png`;
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/diagrams/${storagePath.split("/").map(encodeURIComponent).join("/")}`;
}

// URLs found online recently, so switching between Full post and Teaser
// doesn't check them again. Only hits are kept: a diagram you've just
// published is picked up on the next check.
const onlineCache = new Map<string, number>();
const ONLINE_TTL_MS = 5 * 60 * 1000;

// True when the URL answers 2xx. Used to warn about diagrams not published yet.
async function isOnline(url: string): Promise<boolean> {
  const seen = onlineCache.get(url);
  if (seen && Date.now() - seen < ONLINE_TTL_MS) return true;
  try {
    const response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(5000) });
    if (response.ok) onlineCache.set(url, Date.now());
    return response.ok;
  } catch {
    return false;
  }
}

export async function buildNewsletter(
  contentDir: string,
  folder: string,
  input: { mode: NewsletterMode; diagram?: string | null },
  env: { supabaseUrl?: string; checkOnline?: (url: string) => Promise<boolean> } = {},
): Promise<Newsletter> {
  const { raw } = await readPost(contentDir, folder);
  let data: Record<string, unknown>;
  let body: string;
  try {
    ({ data, body } = splitPost(raw));
  } catch (err) {
    throw new StudioError((err as Error).message, 422);
  }
  const site = await readSite(contentDir);
  const siteUrl = typeof site.data.site_url === "string" && site.data.site_url ? site.data.site_url.replace(/\/$/, "") : null;
  const slug = String(data.slug ?? folder);
  const supabaseUrl = env.supabaseUrl ?? process.env.SUPABASE_URL ?? "";
  const checkOnline = env.checkOnline ?? isOnline;

  const warnings: string[] = [];
  if (!siteUrl) warnings.push("Add your site's address (Site address, on the Site tab) so the email can link to the post.");
  if (String(data.status ?? "draft") !== "published") {
    warnings.push("This post isn't published yet, so the link to it and its diagram images won't work until you set Status to Published and choose Update site.");
  }

  const diagrams = listDiagrams(body);
  const diagram = input.mode === "teaser" ? (input.diagram === undefined ? diagrams[0]?.src ?? null : input.diagram) : null;
  const summary = typeof data.summary === "string" && data.summary.trim() ? data.summary : typeof data.description === "string" ? data.description : "";
  if (input.mode === "teaser" && !(typeof data.summary === "string" && data.summary.trim())) {
    warnings.push(summary ? "This post has no Summary, so the teaser uses its search description." : "This post has no Summary or search description, so the teaser is only a diagram and a link.");
  }

  const used = input.mode === "full" ? diagrams.map((d) => d.src) : diagram ? [diagram] : [];
  if (used.length && !supabaseUrl) {
    warnings.push("The Studio doesn't know your Supabase address (SUPABASE_URL in cli/.env), so diagram images can't be linked.");
  } else if (used.length) {
    const offline = (await Promise.all(used.map(async (src) => ((await checkOnline(diagramPngUrl(supabaseUrl, src))) ? null : src)))).filter(Boolean);
    if (offline.length) warnings.push(`These diagrams aren't online yet; choose Update site first: ${offline.join(", ")}`);
  }

  // Images stored next to the post become their public addresses, the ones
  // `semi publish` uploads them to, so the email's <img> tags work.
  let emailBody = body;
  if (input.mode === "full") {
    const tree = parseBody(body);
    const refs = collectLocalImages(tree);
    if (refs.length) {
      try {
        const images = await loadPostImages(tree, contentDir, path.join(contentDir, "posts", folder, "post.md"));
        if (!supabaseUrl) {
          warnings.push("The Studio doesn't know your Supabase address (SUPABASE_URL in cli/.env), so the post's images can't be linked.");
        } else {
          const urls = new Map(images.map((i) => [i.url, postImageUrl(supabaseUrl, i.storagePath)]));
          emailBody = rewriteImageMarkdown(body, refs, urls);
          const offline = (await Promise.all(images.map(async (i) => ((await checkOnline(urls.get(i.url)!)) ? null : i.rel)))).filter(Boolean);
          if (offline.length) warnings.push(`These images aren't online yet; choose Update site first: ${offline.join(", ")}`);
        }
      } catch (err) {
        warnings.push((err as Error).message);
      }
    }
  }

  if (input.mode === "full" && /^\s*\|?(\s*:?-+:?\s*\|)+\s*(:?-+:?)?\s*$/m.test(body)) {
    warnings.push("Substack's editor has no tables, so each table in this post is sent as a bulleted list, one item per row.");
  }

  const base = siteUrl ?? "https://your-site.example";
  const html = renderEmailHtml({
    directives: await loadDirectiveRuntime(contentDir),
    mode: input.mode,
    body: emailBody,
    summary,
    diagram,
    postUrl: `${base}/p/${slug}`,
    siteUrl: base,
    siteTitle: typeof site.data.site_title === "string" ? site.data.site_title : "",
    diagramUrl: (src) => diagramPngUrl(supabaseUrl, src),
  });

  return {
    title: String(data.title ?? ""),
    subtitle: typeof data.subtitle === "string" ? data.subtitle : "",
    html,
    diagrams,
    diagram,
    siteUrl,
    warnings,
  };
}
