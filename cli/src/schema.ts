// cli/src/schema.ts
// A plain description of the content model this CLI actually parses and
// persists today, so `semi schema` can teach an agent the model without it
// reading CLAUDE.md or the SQL migrations. Kept in sync with sync-post.ts,
// sync-page.ts, sync-series.ts, and sync-site.ts by hand — this is
// documentation, not a derived introspection of those files.

import { RESERVED_SLUGS } from "./sync/shared.js";
import { extensions as installedExtensions } from "./extensions.generated.js";
import { DEFAULT_COLORS, DEFAULT_FONT_NAMES } from "./theme.js";

export interface FrontmatterField {
  name: string;
  required: boolean;
  type: string;
  notes?: string;
  label?: string; // human-readable name for forms (the Studio)
  description?: string; // one-line explanation shown under the field and by `semi schema`
  default?: unknown; // value used when the field is absent (shown by the Studio)
}

export interface Directive {
  name: string;
  kind: "container" | "leaf";
  syntax: string;
  notes?: string;
}

export interface ContentSchema {
  reservedSlugs: string[];
  extensionDirectives: { name: string; extension: string; kind: "leaf" | "container" }[];
  post: {
    location: string;
    frontmatter: FrontmatterField[];
    directives: Directive[];
  };
  page: {
    location: string;
    frontmatter: FrontmatterField[];
  };
  series: {
    location: string;
    fields: FrontmatterField[];
  };
  site: {
    location: string;
    fields: FrontmatterField[];
  };
}


export function getSchema(): ContentSchema {
  return {
    reservedSlugs: [...RESERVED_SLUGS],
    extensionDirectives: installedExtensions.flatMap((e) =>
      Object.entries(e.cli?.directives ?? {}).map(([name, def]) => ({ name, extension: e.id, kind: def.kind })),
    ),
    post: {
      location: "posts/<folder>/post.md",
      frontmatter: [
        // Order is the Studio's form order: what every post needs first, the
        // rarely-touched and not-yet-shown fields last.
        { name: "title", required: true, type: "string", label: "Title", description: "The post's headline: on the post itself, in post lists, as the title in Google results and in link previews (LinkedIn, X, Slack). Google shows about 60 characters." },
        { name: "subtitle", required: false, type: "string", label: "Subtitle", description: "One line under the title on the post. Link previews use it when Search description is empty." },
        { name: "description", required: false, type: "string", label: "Search description", description: "Shown under the title in Google results and when someone shares the link on LinkedIn, X or Slack. Under 160 characters. When empty, the subtitle is used." },
        { name: "slug", required: true, type: "string", notes: "lowercase letters, digits, hyphens; must not be a reserved slug", label: "URL slug", description: "The post's address, /p/<slug>. Keep a post's Substack slug so old links still work. Changing it renames the post's folder when you save; once the post is published, the old address redirects to the new one." },
        { name: "status", required: false, type: "draft | scheduled | published", notes: "defaults to draft; scheduled is accepted but does nothing yet (the post stays off the site, like a draft)", label: "Status", description: "Takes effect when you choose Update site." },
        { name: "publish_at", required: false, type: "date", notes: "overrides the date shown on the post, its place in post lists and the feed, and its link-preview date; the real first-publish time is kept, and clearing this brings it back; it does not schedule: a future date still publishes now", label: "Publish date", description: "The date shown on the post, if you want a different one from when you first published it (for example, the date it first appeared elsewhere). It also sets the post's place in lists and the feed. Leave empty to use the real date. It doesn't schedule the post." },
        { name: "series", required: false, type: "string", notes: "must match an existing series slug", label: "Series", description: "The series this post belongs to. The post is listed on the series page." },
        { name: "series_order", required: false, type: "number", notes: "required together with series, omitted together with it", label: "Part number", description: "This post's position in its series: 1 for the first part, and so on." },
        { name: "level", required: false, type: "beginner | intermediate | advanced", label: "Level", description: "Who the post is written for." },
        { name: "summary", required: false, type: "string", label: "Summary", description: "Two or three sentences that sum up the post, shown under its title in the post lists on your homepage and series pages." },
        { name: "topics", required: false, type: "string[]", notes: "parsed but not persisted yet — no topic table in this phase", label: "Topics", description: "Topic tags. Not saved to the site yet." },
        { name: "comments", required: false, type: "boolean", default: true, notes: "defaults to true; set to false to disable", label: "Comments", description: "Allow reader comments on this post." },
        { name: "email", required: false, type: "boolean", default: false, notes: "defaults to false", label: "Email", description: "Marks the post as one to send as a newsletter. Not used by the site yet." },
        { name: "author", required: false, type: "string", notes: "parsed but not persisted yet — single-author v1 has no author column", label: "Author", description: "Byline for a guest post. Not saved to the site yet; the site-wide author is shown." },
        { name: "answers", required: false, type: "string[]", notes: "persisted; listed in /p/<slug>.md for AI tools, never on the web page or in the newsletter copy", label: "Questions it answers", description: "Questions this post answers, worded the way a reader would ask them. Readers never see them: they go in the post's Markdown version for AI tools (/p/<slug>.md)." },
        { name: "faq", required: false, type: "array", notes: "list of { q, a }; persisted; listed in /p/<slug>.md for AI tools, never on the web page or in the newsletter copy", label: "FAQ", description: "Short question-and-answer pairs, each with q and a. Readers never see them: they go in the post's Markdown version for AI tools (/p/<slug>.md)." },
        { name: "previous_slugs", required: false, type: "string[]", notes: "old slugs of this post; each redirects to /p/<slug>. The Studio adds one when you change a published post's slug", label: "Previous slugs", description: "Old addresses of this post. Each one redirects to the current address. The Studio adds one when you change a published post's slug, so you rarely need to edit this." },
      ],
      directives: [
        {
          name: "prompt",
          kind: "container",
          syntax: ':::prompt{title="..."}\\n...\\n:::',
          notes: "rendered as a blockquote with the title as its lead line",
        },
        {
          name: "diagram",
          kind: "leaf",
          syntax: '::diagram{src="diagrams/<topic>/<file>" alt="..." caption="..."}',
          notes: "src must be diagrams/<topic>/<file> — exactly one subfolder under the shared diagrams/ folder",
        },
      ],
    },
    page: {
      location: "pages/*.md",
      frontmatter: [
        { name: "title", required: true, type: "string", label: "Title", description: "The page's heading." },
        { name: "slug", required: true, type: "string", notes: "lowercase letters, digits, hyphens; must not be a reserved slug", label: "URL slug", description: "The page's address, /<slug>. Can't be a reserved word. Changing it renames the page's file when you save; once published, the old address redirects to the new one." },
        { name: "description", required: false, type: "string", label: "Search description", description: "Shown under the title in Google results and when someone shares the link on LinkedIn, X or Slack. Under 160 characters." },
        { name: "comments", required: false, type: "boolean", default: false, notes: "defaults to false", label: "Comments", description: "Allow reader comments on this page." },
        { name: "previous_slugs", required: false, type: "string[]", notes: "old slugs of this page; each redirects to /<slug>. The Studio adds one when you change the slug", label: "Previous slugs", description: "Old addresses of this page. Each one redirects to the current address. The Studio adds one when you change the slug, so you rarely need to edit this." },
      ],
    },
    series: {
      location: "series/*.yml",
      fields: [
        { name: "title", required: true, type: "string", label: "Title", description: "The series name, shown on its page and on each post in it." },
        { name: "slug", required: true, type: "string", notes: "posts refer to a series by this slug", label: "URL slug", description: "The series address, /series/<slug>. Changing it renames the series file and updates every post in the series when you save; once published, the old address redirects to the new one." },
        { name: "blurb", required: false, type: "string", label: "Blurb", description: "One line under the series title." },
        { name: "previous_slugs", required: false, type: "string[]", notes: "old slugs of this series; each redirects to /series/<slug>. The Studio adds one when you change the slug", label: "Previous slugs", description: "Old addresses of this series. Each one redirects to the current address. The Studio adds one when you change the slug, so you rarely need to edit this." },
      ],
    },
    site: {
      location: "site.yml",
      fields: [
        { name: "site_title", required: true, type: "string", notes: "short site name — navbar wordmark, <title> tag and the site name in link previews", label: "Site title", description: "Short name for the navbar, browser tab and link previews." },
        { name: "hero.headline", required: true, type: "string", label: "Headline", description: "The large line at the top of the homepage." },
        { name: "hero.subheadline", required: false, type: "string", notes: "the publication description, shown under the homepage headline; hidden when absent", label: "Publication description", description: "What your publication is about, in a line or two. Shown under the headline on your homepage." },
        { name: "nav", required: false, type: "{ label: string, href: string }[]", notes: "links after the permanent Home link; the navbar always shows the logo and Home", label: "Nav links", description: "Links in the navbar, after Home." },
        { name: "creator_bio", required: false, type: "string", notes: "Markdown; rendered to HTML on sync; shown under the publication description on the homepage, hidden when absent; `bio` is its old name and still accepted", label: "Creator bio", description: "A line about you, in Markdown. Shown under the publication description on your homepage." },
        { name: "footer.copyright", required: false, type: "string", notes: 'name shown after "© <year>" in the footer; the year is added automatically', label: "Copyright name", description: 'Shown after "© <year>" in the footer. The year is added for you.' },
        { name: "footer.links", required: false, type: "{ label: string, href: string }[]", notes: "links in the footer", label: "Footer links", description: "Links in the footer." },
        { name: "description", required: false, type: "string", notes: "site <meta description>; omitted from the page when absent", label: "Search description", description: "Shown in search results and in link previews of your homepage. Posts use their own description. Under 160 characters." },
        { name: "author", required: false, type: "string", notes: "byline shown on every post; no byline when absent", label: "Author", description: "Byline on every post, including guest posts for now: a post's own author isn't shown on the site yet. No byline when empty." },
        { name: "home_label", required: false, type: "string", notes: 'label of the permanent first nav link; defaults to "Home"', label: "Home link label", description: 'The first link in the navbar. "Home" when empty.' },
        { name: "site_url", required: false, type: "string", notes: "the site's public address (http/https, no path); used for links in newsletter copies, the sitemap and robots.txt; without it they use the address the request came in on", label: "Site address", description: "Your site's public address, such as https://example.com. Used for links in newsletter copies and in your sitemap for search engines." },
        { name: "subscribe_url", required: false, type: "string", notes: "where the subscribe box sends the reader's email (GET ?email=); the subscribe box is hidden when absent", label: "Subscribe URL", description: "Your newsletter's signup address, for example Substack's. The subscribe box is hidden when empty." },
        { name: "email.from", required: false, type: "string", notes: 'sender of emails the site sends (ctx.sendMail): "Name <address>" or an address; its domain must be verified in Resend; email is off when absent', label: "Send emails from", description: "Emails the site sends (for example a waitlist confirmation) come from this address, such as \"Your Publication <hello@example.com>\". Verify its domain in Resend first. Newsletters still go out from Substack." },
        { name: "email.reply_to", required: false, type: "string", notes: "where replies go; email.from when absent", label: "Replies go to", description: "Where replies to those emails go. The sending address when empty." },
        { name: "previous_site_url", required: false, type: "string", notes: "the publication's previous home (http/https, no path), such as its Substack address; any address the site doesn't have goes to the same address there (/subscribe to subscribe_url)", label: "Previous site address", description: "Where your posts lived before, such as https://you.substack.com. Any address this site doesn't have, such as an old post you didn't bring over, sends readers to the same address there, and /subscribe goes to your Subscribe URL. Your own posts and pages always come first. While this is set, a mistyped address shows the previous site's \"not found\" page instead of yours. Clear it once old links stop mattering, then publish." },
        { name: "empty_state", required: false, type: "string", notes: 'text shown for a list with no posts; defaults to "No posts published yet."', label: "Empty list text", description: 'Shown when a list has no posts. "No posts published yet." when empty.' },
        { name: "images.logo", required: false, type: "path", notes: "navbar wordmark, relative to the content folder; the site title is shown as text when absent", label: "Logo", description: "Navbar wordmark. The site title shows as text when empty." },
        { name: "images.icon", required: false, type: "path", notes: "navbar square icon, relative to the content folder; no icon when absent", label: "Icon", description: "Square icon beside the logo." },
        { name: "images.favicon", required: false, type: "path", notes: "browser-tab icon, relative to the content folder; none when absent", label: "Favicon", description: "Browser-tab icon." },
        { name: "images.watermark", required: false, type: "path", notes: "stamped on diagram PNGs at render time (png/jpg/webp/svg); diagrams get no watermark when absent", label: "Diagram watermark", description: "Stamped in the corner of every diagram. None when empty." },
        { name: "images.social", required: false, type: "path", notes: "link-preview image (Open Graph and X card), relative to the content folder; png or jpg, ideally 1200x630; posts use their first diagram first; no image when absent", label: "Link preview image", description: "Shown when someone shares a link to your site on LinkedIn, X, Slack and so on. PNG or JPG, ideally 1200 × 630 pixels. A post's preview uses its first diagram when it has one." },
        { name: "theme.fonts.heading", required: false, type: "{ name: string, files: path[] }", notes: `font for titles and headings; files are .woff2/.woff/.ttf/.otf in the content folder, weight and style read from each file; ${DEFAULT_FONT_NAMES.heading} when absent`, label: "Heading font", description: "Titles and headings." },
        { name: "theme.fonts.body", required: false, type: "{ name: string, files: path[] }", notes: `font for all other text, same rules as the heading font; ${DEFAULT_FONT_NAMES.body} when absent`, label: "Body font", description: "Post text and everything else." },
        { name: "theme.colors.text", required: false, type: "hex colour", notes: `main text colour; "${DEFAULT_COLORS.text}" when absent`, label: "Text colour", description: "Body text and headings." },
        { name: "theme.colors.background", required: false, type: "hex colour", notes: `page background; "${DEFAULT_COLORS.background}" when absent`, label: "Background colour", description: "The page background." },
        { name: "theme.colors.accent", required: false, type: "hex colour", notes: `links, quote borders and new diagrams; "${DEFAULT_COLORS.accent}" when absent`, label: "Accent colour", description: "Links, quote borders and new diagrams." },
        { name: "theme.colors.muted", required: false, type: "hex colour", notes: `captions and secondary text; "${DEFAULT_COLORS.muted}" when absent`, label: "Muted colour", description: "Captions, dates and other secondary text." },
      ],
    },
  };
}

export function formatSchemaHuman(schema: ContentSchema): string {
  const lines: string[] = [];
  lines.push(`Reserved slugs (cannot be used for a post or page): ${schema.reservedSlugs.join(", ")}`);

  lines.push("", `Post — ${schema.post.location}`);
  for (const field of schema.post.frontmatter) {
    lines.push(`  ${field.name}${field.required ? " (required)" : ""}: ${field.type}${field.notes ? ` — ${field.notes}` : ""}`);
    if (field.description) lines.push(`      ${field.description}`);
  }
  lines.push("  Directives:");
  for (const directive of schema.post.directives) {
    lines.push(`    ${directive.syntax}`);
    if (directive.notes) lines.push(`      ${directive.notes}`);
  }
  for (const d of schema.extensionDirectives) lines.push(`    ::${d.name} (${d.kind}, from the extension "${d.extension}"; needs extensions.${d.extension} in site.yml)`);

  lines.push("", `Page — ${schema.page.location}`);
  for (const field of schema.page.frontmatter) {
    lines.push(`  ${field.name}${field.required ? " (required)" : ""}: ${field.type}${field.notes ? ` — ${field.notes}` : ""}`);
  }

  lines.push("", `Series — ${schema.series.location}`);
  for (const field of schema.series.fields) {
    lines.push(`  ${field.name}${field.required ? " (required)" : ""}: ${field.type}`);
  }

  lines.push("", `Site — ${schema.site.location}`);
  for (const field of schema.site.fields) {
    lines.push(`  ${field.name}${field.required ? " (required)" : ""}: ${field.type}${field.notes ? ` — ${field.notes}` : ""}`);
  }

  return lines.join("\n");
}
