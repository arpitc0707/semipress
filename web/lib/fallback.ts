// Where to send a reader whose address isn't on this site, so old links from a
// previous platform keep working (for example a Substack, Ghost or WordPress
// site the publication moved off but still keeps at its own address). Checked
// only after the site's own posts, pages and redirects have found nothing, so
// a post brought over later takes its address back automatically.
//
// - /subscribe: the subscribe URL, else the previous site's /subscribe.
// - Anything else: the same address on the previous site.
//
// Returns null (the usual 404) when no previous site is set.
export function fallbackTarget(
  path: string,
  settings: { previousSiteUrl: string | null; subscribeUrl: string | null },
): string | null {
  const previous = settings.previousSiteUrl?.replace(/\/+$/, "") || null;
  if (path.replace(/\/+$/, "") === "/subscribe" && settings.subscribeUrl) return settings.subscribeUrl;
  return previous ? `${previous}${path}` : null;
}
