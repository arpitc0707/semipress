import type { Metadata } from "next";

// What link previews (Open Graph, X cards) and search engines get for one
// address. Next.js merges metadata one top-level key at a time, so every page
// passes the whole set here rather than relying on the layout's.
export type SocialSettings = {
  siteTitle: string;
  description: string | null;
  socialImageUrl: string | null;
};

export type SocialPage = {
  path: string; // canonical address, relative to site_url (metadataBase)
  title?: string; // the page's own title; the site title when absent
  description?: string | null;
  image?: string | null; // falls back to the site's link-preview image
  type?: "website" | "article";
  publishedTime?: string | null;
  modifiedTime?: string | null; // a post's updated_at: its last publish that changed it
  markdownPath?: string; // a plain-Markdown version of the page, for AI tools
};

export function socialMetadata(settings: SocialSettings | null, page: SocialPage): Metadata {
  const title = page.title ?? settings?.siteTitle;
  const description = page.description ?? settings?.description ?? undefined;
  const image = page.image ?? settings?.socialImageUrl ?? null;
  const images = image ? [{ url: image }] : undefined;
  return {
    alternates: {
      canonical: page.path,
      types: {
        "application/rss+xml": [{ url: "/feed", title: settings?.siteTitle ?? "RSS" }],
        ...(page.markdownPath ? { "text/markdown": page.markdownPath } : {}),
      },
    },
    openGraph: {
      type: page.type ?? "website",
      url: page.path,
      siteName: settings?.siteTitle,
      title,
      description,
      images,
      ...(page.type === "article" && page.publishedTime ? { publishedTime: page.publishedTime } : {}),
      ...(page.type === "article" && page.modifiedTime ? { modifiedTime: page.modifiedTime } : {}),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images },
  };
}

// A post's preview image: its first diagram (or other image), if any.
export function firstImage(html: string): string | null {
  const match = /<img\b[^>]*\bsrc="([^"]+)"/i.exec(html);
  return match ? match[1].replace(/&amp;/g, "&") : null;
}

// Structured data for a post (schema.org BlogPosting), which Google reads for
// the headline, image, author and the published and last-updated dates.
// Returned as a JSON string with "<" escaped, ready for a
// <script type="application/ld+json"> tag.
export function articleJsonLd(post: {
  url: string;
  title: string;
  description: string | null;
  image: string | null;
  publishedTime: string | null;
  modifiedTime: string | null;
  author: string | null;
  siteTitle: string | null;
}): string {
  const data = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    url: post.url,
    mainEntityOfPage: post.url,
    ...(post.description ? { description: post.description } : {}),
    ...(post.image ? { image: [post.image] } : {}),
    ...(post.publishedTime ? { datePublished: post.publishedTime } : {}),
    ...(post.modifiedTime ? { dateModified: post.modifiedTime } : {}),
    ...(post.author ? { author: { "@type": "Person", name: post.author } } : {}),
    ...(post.siteTitle ? { publisher: { "@type": "Organization", name: post.siteTitle } } : {}),
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
