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
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images },
  };
}

// A post's preview image: its first diagram (or other image), if any.
export function firstImage(html: string): string | null {
  const match = /<img\b[^>]*\bsrc="([^"]+)"/i.exec(html);
  return match ? match[1].replace(/&amp;/g, "&") : null;
}
