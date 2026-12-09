import { headers } from "next/headers";
import { getSiteSettings } from "@/lib/site";
import { getLlmsLists } from "@/lib/markdown-source";
import { buildLlmsTxt } from "@/lib/markdown-export";
import { siteBase } from "@/lib/seo";

// /llms.txt (llmstxt.org): what the site is, then every published post,
// series and page with a one-line description. Posts link to their .md.
export async function GET(): Promise<Response> {
  // Read the request first, so this is built per request, never at build time.
  const requestHeaders = await headers();
  const [settings, lists] = await Promise.all([getSiteSettings(), getLlmsLists()]);
  const base = siteBase(settings?.siteUrl ?? null, requestHeaders);
  const txt = buildLlmsTxt(base, {
    siteTitle: settings?.siteTitle ?? "Site",
    description: settings?.description ?? null,
    publicationDescription: settings?.publicationDescription ?? null,
    author: settings?.author ?? null,
    ...lists,
  });
  return new Response(txt, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
