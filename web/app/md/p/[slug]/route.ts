import { headers } from "next/headers";
import { getSiteSettings } from "@/lib/site";
import { getMarkdownPost } from "@/lib/markdown-source";
import { buildPostMarkdown } from "@/lib/markdown-export";
import { getRedirect } from "@/lib/redirects";
import { siteBase } from "@/lib/seo";

// /p/<slug>.md (rewritten here by next.config.ts): the post as plain Markdown
// for AI tools and agents, including its summary, the questions it answers
// and its FAQ, which the web page doesn't show.
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  const { slug } = await params;
  const requestHeaders = await headers();
  const settings = await getSiteSettings();
  const base = siteBase(settings?.siteUrl ?? null, requestHeaders);
  const post = await getMarkdownPost(slug, base, settings?.author ?? null);

  if (!post) {
    // An old slug of a renamed post: send agents to the current Markdown.
    const target = await getRedirect(`/p/${slug}`);
    if (target) return Response.redirect(`${base}${target}.md`, 308);
    return new Response("Not found\n", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  return new Response(buildPostMarkdown(base, post), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      // The web page is the one search engines should list.
      Link: `<${base}/p/${post.slug}>; rel="canonical"`,
      "X-Robots-Tag": "noindex",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
