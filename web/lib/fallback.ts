// Where to send a reader whose address isn't on this site, so old links from a
// previous platform keep working (for example a Substack the publication moved
// off but still keeps at its own address). Checked only after the site's own
// posts, pages and redirects have found nothing, so a post brought over later
// takes its address back automatically.
//
// - /p/<slug>: the same post on the previous site.
// - /subscribe: the subscribe URL, else the previous site's /subscribe.
// - /archive and /s/<section>: the same address on the previous site, else home.
//
// Returns null when the reader should get the usual 404.
export function fallbackTarget(
  path: string,
  settings: { previousSiteUrl: string | null; subscribeUrl: string | null },
): string | null {
  const previous = settings.previousSiteUrl?.replace(/\/+$/, "") || null;
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 2 && parts[0] === "p") return previous ? `${previous}${path}` : null;
  if (parts.length === 1 && parts[0] === "subscribe") {
    return settings.subscribeUrl ?? (previous ? `${previous}/subscribe` : null);
  }
  if ((parts.length === 1 && parts[0] === "archive") || (parts.length === 2 && parts[0] === "s")) {
    return previous ? `${previous}${path}` : "/";
  }
  return null;
}
