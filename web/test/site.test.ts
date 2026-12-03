import { test } from "node:test";
import assert from "node:assert/strict";
import { getSiteSettings } from "../lib/site.ts";

const RUN_DB_TESTS = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

test(
  "getSiteSettings returns the real site settings row",
  { skip: !RUN_DB_TESTS },
  async () => {
    const settings = await getSiteSettings();
    assert.ok(settings);
    assert.equal(settings?.siteTitle, "semitechnicals");
    assert.ok(settings!.nav.length >= 1);
    assert.ok(settings!.bioHtml.includes("Arpit Choudhury"));
    assert.equal(typeof settings!.footer.copyright, "string");
    assert.ok(settings!.footer.links.length >= 1);
    // Branding comes from site.yml, with neutral fallbacks for anything omitted.
    assert.ok(settings!.homeLabel.length > 0);
    assert.ok(settings!.emptyState.length > 0);
    assert.ok(settings!.logoUrl?.includes("/site-assets/logo-"));
    assert.ok(settings!.iconUrl?.includes("/site-assets/icon-"));
    assert.ok(settings!.faviconUrl?.includes("/site-assets/favicon-"));
  },
);
