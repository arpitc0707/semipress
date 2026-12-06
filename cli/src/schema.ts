// cli/src/schema.ts
// A plain description of the content model this CLI actually parses and
// persists today, so `semi schema` can teach an agent the model without it
// reading CLAUDE.md or the SQL migrations. Kept in sync with sync-post.ts,
// sync-page.ts, sync-series.ts, and sync-site.ts by hand — this is
// documentation, not a derived introspection of those files.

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

const RESERVED_SLUGS = ["p", "series", "topics", "feed", "api", "go"];

export function getSchema(): ContentSchema {
  return {
    reservedSlugs: RESERVED_SLUGS,
    post: {
      location: "posts/<folder>/post.md",
      frontmatter: [
        { name: "slug", required: true, type: "string", notes: "lowercase letters, digits, hyphens; must not be a reserved slug", label: "URL slug", description: "The post's address, /p/<slug>. Keep a post's Substack slug so old links still work." },
        { name: "title", required: true, type: "string", label: "Title", description: "The post's headline." },
        { name: "subtitle", required: false, type: "string", label: "Subtitle", description: "One line shown under the title." },
        { name: "description", required: false, type: "string", label: "Search description", description: "Shown in search results and link previews. Under 160 characters." },
        { name: "summary", required: false, type: "string", label: "Summary", description: "The answer-first paragraph: two or three sentences that sum up the post." },
        { name: "answers", required: false, type: "string[]", label: "Questions it answers", description: "Questions this post answers, in readers' own words." },
        { name: "faq", required: false, type: "array", label: "FAQ", description: "Optional short question-and-answer pairs, each with q and a." },
        { name: "level", required: false, type: "beginner | intermediate | advanced", label: "Level", description: "Who the post is written for." },
        { name: "series", required: false, type: "string", notes: "must match an existing series slug", label: "Series", description: "The series this post belongs to." },
        { name: "series_order", required: false, type: "number", notes: "required together with series, omitted together with it", label: "Part number", description: "This post's position in its series." },
        { name: "status", required: false, type: "draft | scheduled | published", notes: "defaults to draft", label: "Status", description: "Only published posts appear on the site." },
        { name: "publish_at", required: false, type: "date", label: "Publish date", description: "The date and time the post is published." },
        { name: "comments", required: false, type: "boolean", default: true, notes: "defaults to true; set to false to disable", label: "Comments", description: "Allow reader comments on this post." },
        { name: "email", required: false, type: "boolean", default: false, notes: "defaults to false", label: "Email", description: "Marks the post as one to send as a newsletter. Not used by the site yet." },
        { name: "author", required: false, type: "string", notes: "parsed but not persisted yet — single-author v1 has no author column", label: "Author", description: "Byline for a guest post. Not saved to the site yet; the site-wide author is shown." },
        { name: "topics", required: false, type: "string[]", notes: "parsed but not persisted yet — no topic table in this phase", label: "Topics", description: "Topic tags. Not saved to the site yet." },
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
        { name: "slug", required: true, type: "string", notes: "lowercase letters, digits, hyphens; must not be a reserved slug" },
        { name: "title", required: true, type: "string" },
        { name: "description", required: false, type: "string" },
        { name: "comments", required: false, type: "boolean", notes: "defaults to false" },
      ],
    },
    series: {
      location: "series/*.yml",
      fields: [
        { name: "slug", required: true, type: "string" },
        { name: "title", required: true, type: "string" },
        { name: "blurb", required: false, type: "string" },
      ],
    },
    site: {
      location: "site.yml",
      fields: [
        { name: "site_title", required: true, type: "string", notes: "short site name — navbar wordmark and <title> tag" },
        { name: "hero.headline", required: true, type: "string" },
        { name: "hero.subheadline", required: true, type: "string" },
        { name: "nav", required: true, type: "{ label: string, href: string }[]" },
        { name: "bio", required: true, type: "string", notes: "Markdown; rendered to HTML on sync" },
        { name: "footer.copyright", required: false, type: "string", notes: 'name shown after "© <year>" in the footer; the year is added automatically' },
        { name: "footer.links", required: false, type: "{ label: string, href: string }[]", notes: "links in the footer" },
        { name: "description", required: false, type: "string", notes: "site <meta description>; omitted from the page when absent" },
        { name: "author", required: false, type: "string", notes: "byline shown on every post; no byline when absent" },
        { name: "home_label", required: false, type: "string", notes: 'label of the permanent first nav link; defaults to "Home"' },
        { name: "subscribe_url", required: false, type: "string", notes: "where the subscribe box sends the reader's email (GET ?email=); the subscribe box is hidden when absent" },
        { name: "empty_state", required: false, type: "string", notes: 'text shown for a list with no posts; defaults to "No posts published yet."' },
        { name: "images.logo", required: false, type: "path", notes: "navbar wordmark, relative to the content folder; the site title is shown as text when absent" },
        { name: "images.icon", required: false, type: "path", notes: "navbar square icon, relative to the content folder; no icon when absent" },
        { name: "images.favicon", required: false, type: "path", notes: "browser-tab icon, relative to the content folder; none when absent" },
        { name: "images.watermark", required: false, type: "path", notes: "stamped on diagram PNGs at render time (png/jpg/webp/svg); diagrams get no watermark when absent" },
        { name: "theme.fonts.heading", required: false, type: "{ name: string, files: path[] }", notes: "font for titles and headings; files are .woff2/.woff/.ttf/.otf in the content folder, weight and style read from each file; Source Serif 4 when absent" },
        { name: "theme.fonts.body", required: false, type: "{ name: string, files: path[] }", notes: "font for all other text, same rules as the heading font; Inter when absent" },
        { name: "theme.colors.text", required: false, type: "hex colour", notes: 'main text colour; "#1a1a1a" when absent' },
        { name: "theme.colors.background", required: false, type: "hex colour", notes: 'page background; "#fdfcfa" when absent' },
        { name: "theme.colors.accent", required: false, type: "hex colour", notes: 'links, quote borders and new diagrams; "#2f6e57" when absent' },
        { name: "theme.colors.muted", required: false, type: "hex colour", notes: 'captions and secondary text; "#6b6b6b" when absent' },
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
