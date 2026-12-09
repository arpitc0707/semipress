import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { getSiteSettings } from "@/lib/site";
import { getPostBySlug, getPublishedSlugs, getSeriesSiblings } from "@/lib/posts";
import { getRedirect } from "@/lib/redirects";
import { articleJsonLd, firstImage, socialMetadata } from "@/lib/social";
import { siteBase } from "@/lib/seo";
import { fallbackToPreviousSite } from "@/lib/fallback-redirect";
import { computeReadingTime } from "@/lib/reading-time";
import { extractToc } from "@/lib/toc";
import { computeAdjacent, computePartLabel } from "@/lib/series";
import { PostHeader } from "@/components/post/PostHeader";
import { Sidebar } from "@/components/post/Sidebar";
import { PostBody } from "@/components/post/PostBody";
import { PostFooter } from "@/components/post/PostFooter";

export const revalidate = 300;
export const dynamicParams = true;

export async function generateStaticParams() {
  const slugs = await getPublishedSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [post, settings] = await Promise.all([getPostBySlug(slug), getSiteSettings()]);
  if (!post) return {};
  const description = post.description ?? post.subtitle ?? post.summary;
  return {
    // The post title alone, without the layout's " | <site title>": Google shows
    // the site name separately and cuts titles off at about 60 characters.
    title: { absolute: post.title },
    description: description ?? undefined,
    ...socialMetadata(settings, {
      path: `/p/${post.slug}`,
      markdownPath: `/p/${post.slug}.md`,
      title: post.title,
      description,
      image: firstImage(post.body_html),
      type: "article",
      publishedTime: post.published_at,
      modifiedTime: post.updated_at,
    }),
  };
}

export default async function PostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) {
    // An old slug of a renamed post: send readers to its current address.
    const target = await getRedirect(`/p/${slug}`);
    if (target) permanentRedirect(target);
    await fallbackToPreviousSite(`/p/${slug}`);
    notFound();
  }

  const settings = await getSiteSettings();
  const siblings = post.series_id ? await getSeriesSiblings(post.series_id) : [];
  const { prev, next } = computeAdjacent(siblings, slug);
  const partLabel =
    post.series_id && post.series_order !== null
      ? computePartLabel(post.series_order, siblings.length)
      : null;
  const readingTimeMinutes = computeReadingTime(post.body_html);
  // Absolute only when site_url is set; a relative url is still valid JSON-LD.
  const base = settings?.siteUrl ? siteBase(settings.siteUrl, { get: () => null }) : "";
  const jsonLd = articleJsonLd({
    url: `${base}/p/${post.slug}`,
    title: post.title,
    description: post.description ?? post.subtitle ?? post.summary,
    image: firstImage(post.body_html) ?? settings?.socialImageUrl ?? null,
    publishedTime: post.published_at,
    modifiedTime: post.updated_at,
    author: settings?.author ?? null,
    siteTitle: settings?.siteTitle ?? null,
  });
  const rawToc = extractToc(post.body_html);
  const toc = rawToc.length >= 3 ? rawToc : [];

  return (
    <div className="grid w-full grid-cols-1 gap-y-8 px-6 py-12 xl:grid-cols-[1fr_720px_1fr] xl:gap-x-12">
      <Sidebar toc={toc} siblings={siblings} currentSlug={slug} />
      <article className="mx-auto w-full max-w-[720px]">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
        <PostHeader
          seriesSlug={post.series?.slug ?? null}
          seriesTitle={post.series?.title ?? null}
          partLabel={partLabel}
          title={post.title}
          subtitle={post.subtitle}
          publishedAt={post.published_at ?? post.created_at}
          readingTimeMinutes={readingTimeMinutes}
          author={settings?.author ?? null}
        />
        <PostBody html={post.body_html} />
        <PostFooter prev={prev} next={next} slug={slug} subscribeUrl={settings?.subscribeUrl ?? null} />
      </article>
    </div>
  );
}
