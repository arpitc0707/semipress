import type { Metadata } from "next";
import { getSiteSettings } from "@/lib/site";
import { socialMetadata } from "@/lib/social";
import { getRecentPosts } from "@/lib/posts";
import { Hero } from "@/components/home/Hero";
import { PostListItem } from "@/components/PostListItem";
import { Subscribe } from "@/components/Subscribe";

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  return socialMetadata(await getSiteSettings(), { path: "/" });
}

export default async function Home() {
  const [settings, posts] = await Promise.all([getSiteSettings(), getRecentPosts(20)]);

  return (
    <div className="mx-auto max-w-[720px] px-4 py-12">
      {settings && (
        <Hero
          headline={settings.heroHeadline}
          description={settings.publicationDescription}
          creatorBioHtml={settings.creatorBioHtml}
        />
      )}
      {settings?.subscribeUrl && (
        <div className="mt-6">
          <Subscribe url={settings.subscribeUrl} />
        </div>
      )}
      <div className="mt-10 border-t border-muted/20 pt-8">
        <ul className="divide-y divide-muted/20">
          {posts.map((post) => (
            <PostListItem key={post.slug} post={post} />
          ))}
        </ul>
      </div>
    </div>
  );
}
