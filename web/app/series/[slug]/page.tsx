import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { DEFAULT_EMPTY_STATE, getSiteSettings } from "@/lib/site";
import { getSeriesBySlug, getSeriesPosts } from "@/lib/series";
import { getRedirect } from "@/lib/redirects";
import { socialMetadata } from "@/lib/social";
import { fallbackToPreviousSite } from "@/lib/fallback-redirect";
import { PostListItem } from "@/components/PostListItem";

export const revalidate = 300;
export const dynamicParams = true;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const series = await getSeriesBySlug(slug);
  if (!series) return {};
  const settings = await getSiteSettings();
  return {
    title: series.title,
    description: series.blurb ?? undefined,
    ...socialMetadata(settings, { path: `/series/${slug}`, title: series.title, description: series.blurb }),
  };
}

export default async function SeriesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const series = await getSeriesBySlug(slug);
  if (!series) {
    // An old address of a renamed series: send readers to its current one.
    const target = await getRedirect(`/series/${slug}`);
    if (target) permanentRedirect(target);
    await fallbackToPreviousSite(`/series/${slug}`);
    notFound();
  }

  const [posts, settings] = await Promise.all([getSeriesPosts(series.id), getSiteSettings()]);

  return (
    <div className="mx-auto w-full max-w-[720px] px-4 py-12">
      <h1 className="font-serif text-4xl font-bold">{series.title}</h1>
      {series.blurb && <p className="mt-2 text-lg text-muted">{series.blurb}</p>}
      {posts.length === 0 ? (
        <p className="mt-8 text-muted">{settings?.emptyState ?? DEFAULT_EMPTY_STATE}</p>
      ) : (
        <ul className="mt-8 divide-y divide-muted/20">
          {posts.map((post) => (
            <PostListItem key={post.slug} post={post} partNumber={post.seriesOrder} />
          ))}
        </ul>
      )}
    </div>
  );
}
