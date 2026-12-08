import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { getPageBySlug } from "@/lib/pages";
import { getRedirect } from "@/lib/redirects";
import { fallbackToPreviousSite } from "@/lib/fallback-redirect";
import { PostBody } from "@/components/post/PostBody";

export const revalidate = 300;
export const dynamicParams = true;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPageBySlug(slug);
  if (!page) return {};
  return { title: page.title, description: page.description ?? undefined };
}

export default async function GenericPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = await getPageBySlug(slug);
  if (!page) {
    // An old address of a renamed page: send readers to its current one.
    const target = await getRedirect(`/${slug}`);
    if (target) permanentRedirect(target);
    await fallbackToPreviousSite(`/${slug}`);
    notFound();
  }

  return (
    <div className="mx-auto w-full max-w-[720px] px-4 py-12">
      <h1 className="font-serif text-4xl font-bold">{page.title}</h1>
      <div className="mt-8">
        <PostBody html={page.bodyHtml} />
      </div>
    </div>
  );
}
