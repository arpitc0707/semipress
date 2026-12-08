import { redirect } from "next/navigation";
import { getSiteSettings } from "@/lib/site";
import { fallbackTarget } from "@/lib/fallback";

// Sends the reader on when this address belongs to the previous site (see
// fallback.ts); returns normally when it doesn't. A temporary redirect, since
// bringing a post over later gives its address back to this site.
export async function fallbackToPreviousSite(path: string): Promise<void> {
  const settings = await getSiteSettings();
  const target = settings ? fallbackTarget(path, settings) : null;
  if (target) redirect(target);
}
