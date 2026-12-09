import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { getPageBySlug } from "@/lib/pages";
import { getRedirect } from "@/lib/redirects";
import { getSiteSettings } from "@/lib/site";
import { socialMetadata } from "@/lib/social";
import { fallbackToPreviousSite } from "@/lib/fallback-redirect";
import { PostBody } from "@/components/post/PostBody";

export const revalidate = 300;
export const dynamicParams = true;

// Pages live at /<slug>. Every other address that no route matches lands here
// too, so it can go on to the publication's previous site (see fallback.ts).
export async function generateMetadata({
  params,
}: {
  params: Promise<{ path: string[] }>;
}): Promise<Metadata> {
  const { path } = await params;
  if (path.length !== 1) return {};
  const [page, settings] = await Promise.all([getPageBySlug(path[0]), getSiteSettings()]);
  if (!page) return {};
  return {
    title: page.title,
    description: page.description ?? undefined,
    ...socialMetadata(settings, { path: `/${path[0]}`, title: page.title, description: page.description }),
  };
}

export default async function GenericPage({
  params,
}: {
  params: Promise<{ path: string[] }>;
}) {
  const { path } = await params;
  const page = path.length === 1 ? await getPageBySlug(path[0]) : null;
  if (!page) {
    // Re-encode each segment, whether or not Next handed it over decoded.
    const address = "/" + path.map((part) => encodeURIComponent(safeDecode(part))).join("/");
    // An old address of a renamed page: send readers to its current one.
    if (path.length === 1) {
      const target = await getRedirect(`/${path[0]}`);
      if (target) permanentRedirect(target);
    }
    await fallbackToPreviousSite(address);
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

function safeDecode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}
