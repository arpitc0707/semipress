// RSS 2.0 for /feed: the latest published posts, full text included, so
// feed readers can show the whole post. Links and images in a post's HTML
// are made absolute, since a feed reader doesn't know the site's address.

export type FeedPost = {
  slug: string;
  title: string;
  description: string | null;
  publishedAt: string | null;
  bodyHtml: string;
};

export type FeedSite = { siteTitle: string; description: string | null; author: string | null };

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// CDATA can't contain "]]>"; split it across two sections.
const cdata = (text: string) => `<![CDATA[${text.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;

export function absolutizeHtml(html: string, base: string): string {
  return html.replace(/\b(href|src)="\/(?!\/)/g, `$1="${base}/`);
}

export function buildFeed(base: string, site: FeedSite, posts: FeedPost[]): string {
  const items = posts.map((post) => {
    const url = `${base}/p/${post.slug}`;
    return [
      "    <item>",
      `      <title>${escapeXml(post.title)}</title>`,
      `      <link>${escapeXml(url)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
      post.publishedAt ? `      <pubDate>${new Date(post.publishedAt).toUTCString()}</pubDate>` : null,
      site.author ? `      <dc:creator>${escapeXml(site.author)}</dc:creator>` : null,
      post.description ? `      <description>${escapeXml(post.description)}</description>` : null,
      `      <content:encoded>${cdata(absolutizeHtml(post.bodyHtml, base))}</content:encoded>`,
      "    </item>",
    ]
      .filter((line) => line !== null)
      .join("\n");
  });
  const newest = posts.find((post) => post.publishedAt)?.publishedAt;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">',
    "  <channel>",
    `    <title>${escapeXml(site.siteTitle)}</title>`,
    `    <link>${escapeXml(base)}/</link>`,
    `    <description>${escapeXml(site.description ?? site.siteTitle)}</description>`,
    `    <atom:link href="${escapeXml(base)}/feed" rel="self" type="application/rss+xml"/>`,
    "    <language>en</language>",
    newest ? `    <lastBuildDate>${new Date(newest).toUTCString()}</lastBuildDate>` : null,
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ]
    .filter((line) => line !== null)
    .join("\n");
}
