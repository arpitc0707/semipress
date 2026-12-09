import { getSupabaseClient } from "./supabase";
import type { LlmsSource, MarkdownPost } from "./markdown-export";
import { plainBody } from "./markdown-export";

type PostRow = {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  summary: string | null;
  answers: unknown;
  faq: unknown;
  level: string | null;
  published_at: string | null;
  series_order: number | null;
  body_md: string;
  series: { title: string } | null;
};

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "") : []);

const faqPairs = (value: unknown): Array<{ q: string; a: string }> =>
  Array.isArray(value)
    ? value.flatMap((item) => {
        const { q, a } = (item ?? {}) as { q?: unknown; a?: unknown };
        return typeof q === "string" && typeof a === "string" && q.trim() && a.trim() ? [{ q, a }] : [];
      })
    : [];

// One published post, ready for buildPostMarkdown, or null when there's no
// published post at that slug.
export async function getMarkdownPost(slug: string, base: string, author: string | null): Promise<MarkdownPost | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("post")
    .select("id, slug, title, subtitle, description, summary, answers, faq, level, published_at, series_order, body_md, series:series_id(title)")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  const post = data as PostRow | null;
  if (!post) return null;

  const diagrams = await supabase.from("post_diagram").select("diagram:diagram_id(source_path, png_url)").eq("post_id", post.id);
  if (diagrams.error) throw diagrams.error;
  const urls = new Map(
    ((diagrams.data ?? []) as unknown as Array<{ diagram: { source_path: string; png_url: string } | null }>)
      .flatMap((row) => (row.diagram ? [[row.diagram.source_path, row.diagram.png_url] as const] : [])),
  );

  return {
    slug: post.slug,
    title: post.title,
    subtitle: post.subtitle,
    description: post.description,
    summary: post.summary,
    publishedAt: post.published_at,
    level: post.level,
    series: post.series ? { title: post.series.title, order: post.series_order } : null,
    author,
    answers: strings(post.answers),
    faq: faqPairs(post.faq),
    body: plainBody(post.body_md, base, urls),
  };
}

// Everything llms.txt lists: published posts (newest first), series and pages.
export async function getLlmsLists(): Promise<Pick<LlmsSource, "posts" | "series" | "pages">> {
  const supabase = getSupabaseClient();
  const [posts, series, pages] = await Promise.all([
    supabase
      .from("post")
      .select("slug, title, subtitle, description, series:series_id(title)")
      .eq("status", "published")
      .order("published_at", { ascending: false }),
    supabase.from("series").select("slug, title, blurb").order("title"),
    supabase.from("page").select("slug, title, description").order("title"),
  ]);
  for (const result of [posts, series, pages]) if (result.error) throw result.error;
  type ListedPost = { slug: string; title: string; subtitle: string | null; description: string | null; series: { title: string } | null };
  return {
    posts: ((posts.data ?? []) as unknown as ListedPost[]).map((p) => ({
      slug: p.slug,
      title: p.title,
      description: p.description ?? p.subtitle,
      series: p.series?.title ?? null,
    })),
    series: (series.data ?? []) as LlmsSource["series"],
    pages: (pages.data ?? []) as LlmsSource["pages"],
  };
}
