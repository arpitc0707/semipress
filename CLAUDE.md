# Semipress

A local-first publishing site and CMS for one publication per install. It has one author today; contributors and roles are planned (per-post authors come first, see `roadmap.md`). The author's writing lives as Markdown/YAML files in a separate content folder; the `semi` CLI syncs them one way into Supabase; a Next.js site reads from there. The newsletter itself can stay on an external provider such as Substack: the site has no email sending in v1.

The first audience is writers moving their web home off Substack while keeping its newsletter. Use Substack as the example platform in docs, examples and error messages; the code itself stays provider-neutral (for example, `subscribe_url` works with any provider that accepts a GET with `email`).

Semipress is set up, deployed and run with a coding agent (Claude Code first; others may follow). Write docs, setup steps and error messages so that both a writer with no technical background and their agent can follow them (plain language, outcomes first, no unexplained jargon), and offer a prompt to give the agent where that helps. Present AI as a capable tool used with care: say plainly what it does, keep the author in control, and never imply that it writes for them. AI features help around the writing (metadata, diagrams, formatting) and never change the author's words without being asked. Every design choice should favour the author owning their writing home (files on their machine, their own domain and database) over depending on a platform.

This file holds the rules that apply to any publication built on Semipress. Anything specific to one publication (its name, plan, migration notes, house style) belongs in the content folder's own `CLAUDE.md`, not here. Read that one too when you work in a content folder.

## Non-negotiables
- All writing lives as Markdown files on the author's machine. The database is a published copy only. Sync is one-way, from files to the DB, and never writes back.
- No editor on the public site. The Studio is a local app (`semi studio`) that edits the Markdown files directly.
- Keep it lightweight: one publication per install (no multi-tenancy), no SaaS features in the core. One author today, but contributors and roles are planned, so don't hardcode a single author into new code.
- Nothing publication-specific lives in code. Names, copy, branding and links come from the content folder (`site.yml` and the files it points at), with neutral fallbacks when a field is omitted. If you find a hardcoded name, URL or brand asset in `web/` or `cli/`, move it into `site.yml`.

## Stack
Next.js (public site + local Studio), Supabase (Postgres, Auth, Storage, RLS), Tiptap (Studio editor, Markdown round-trip), unified/remark (parsing), Playwright (diagram HTML to PNG), an external newsletter provider such as Substack for newsletters in v1 (the site never sends newsletters), Resend for transactional mail only: one email at a time through `ctx.sendMail` (`packages/mail`), in the publication's layout; sign-in links will use it when sign-in is built; Stripe later (phase 4).

## Content folder
```
<content-folder>/
  site.yml          # site title, hero copy (headline, publication description), nav order, creator bio, footer, description, byline author, subscribe URL, site address, email sender, branding images, theme (fonts, colours), extensions (folder, settings per installed extension) (feedback reactions: planned, not synced yet)
  assets/           # logo, icon, favicon, diagram watermark (paths set in site.yml images)
  diagram-style.yml # diagram style guide: font, colours, dimensions, watermark
  writing-style.md  # writing conventions applied when importing a Google Doc
  series/*.yml
  sponsors/*.yml
  links.yml         # curated links
  pages/*.md        # served at /<slug>
  posts/<folder>/post.md   # served at /p/<slug>; name the folder after the slug
  posts/<folder>/images/*  # pictures for that post, written ![alt](images/x.png); uploaded on publish (PNG, JPG, GIF, WebP, AVIF; 10 MB)
  diagrams/<topic>/*.html|*.svg   # master folder, shared across posts; path is permanent, never moved
  ideas.md          # one list of content ideas (## groups, a table row per idea, a Status column); not synced; the Studio will make it interactive (roadmap)
  drafts/           # ignored by sync
```
Post frontmatter: title, subtitle, slug, description, summary, answers, faq, author, series, series_order, level (beginner|intermediate|advanced), topics, status, publish_at, email, comments. Run `semi schema` for the fields the CLI actually persists today.
Custom directives (core): `:::prompt{title}`, `::diagram{src alt caption}`, `::subscribe`, `::series-list`, `::video{youtube title}`. `::testimonials` and `::sponsor-stats` belong to the planned testimonials and sponsorships extensions.
Videos: free videos on YouTube, embedded via a click-to-load thumbnail facade using youtube-nocookie; in an email version a video becomes its thumbnail linking to the post. Paid recordings on Bunny Stream with signed URLs are a planned extension, not core. Never store video files in Supabase.

## Extensions
Features that aren't core ship as extensions (design: `docs/specs/2026-12-10-extensions-platform-design.md`). Comments (with private reactions, questions and @mentions), testimonials, sponsorships (`sponsors/*.yml`, `::sponsor-stats`, `/go/<id>`) and paid video are planned as extensions; don't build them into core code. Reader auth (Supabase Auth, profiles, sign-in UI) and stable block ids stay core: extensions build on them. Nothing extension-specific goes into the core. Run `semi extension list --check` after touching `extensions.json` or the generated registries; never hand-edit `*.generated.ts`.

## URLs
`/p/<slug>` posts, `/<slug>` pages, `/series/<slug>`, `/topics/<slug>`, `/links`, `/testimonials`, `/feed` (RSS), `/p/<slug>.md`, `/llms.txt`, `/go/<id>` (sponsor click redirect). `/ext/<id>/...` (extension pages), `/api/ext/<id>/...` (extension API routes). Reserved slugs: p, series, topics, feed, api, go, ext. Renamed posts, pages and series redirect from their old addresses automatically (`previous_slugs`, one `redirect` table keyed by old path with one foreign key per kind). Any address the site doesn't have (for example a Substack post not brought over, or Substack's `/archive`) goes to the same address on `previous_site_url` from `site.yml` (`/subscribe` to `subscribe_url`), with a temporary redirect, only after the site's own posts, pages, series and redirects find nothing; a general `redirects` list is still planned (see `roadmap.md`). Either only works when the publication keeps its domain and points it at Semipress.

## Key behaviours
- Stable block ids (core): sync matches blocks against the previous version (identical keeps its id; about 70% similar in the same neighbourhood keeps its id; otherwise a new id). Comments store the quoted text as a fallback.
- Theme and diagram style guide: `site.yml`'s `theme` sets the fonts and the text, background, accent and muted colours for the site and is the source of the font, text colour and accent for new diagrams; `diagram-style.yml` in the content folder holds the diagram-only rest (background, second accent, canvas size, padding, watermark clearance). Tints are 25% colour, 75% white. The Studio generates a style brief for Claude Design / Claude Code from it, the sync warns (never blocks) on violations, and the renderer normalizes PNG width. The watermark is an image from `site.yml` (`images.watermark`), stamped by the renderer; with none configured, diagrams get no watermark. Generated diagrams never draw their own watermark; they leave the bottom-right corner clear.
- Diagram from selection: in the Studio, select text and choose Make diagram (or Refine diagram on a ::diagram line). Claude Design has no API, so the Studio runs headless Claude Code (`claude -p`, no tools) on the author's machine, using the author's own Claude plan (no Anthropic API key) with the selection, post context and the style brief (theme + `diagram-style.yml`). Two formats: an HTML canvas of positioned elements (default) or a mermaid ERD the Studio wraps in a page. Claude only answers; the Studio writes the file to the master diagrams/<topic>/ folder and inserts a ::diagram line. Follow-up prompts make versions while the dialog is open; Git keeps history after Save. Fallback: Open in Claude Design copies the prompt and style brief for a manual export. See `docs/specs/2026-12-08-make-diagram-design.md`.
- Suggest metadata (Studio): drafts `description`, `summary`, `answers`, `faq` and `topics` from the post body with headless Claude Code (`claude -p`, the author's own plan, no API key, no tools). Suggestions only fill the form; nothing is written until Save. See `docs/specs/2026-12-05-studio-slice-1-design.md`.
- Diagram rendering: Playwright renders each diagram's HTML to a PNG, cropped to the diagram's own content box, never to the page or a container that stretches to viewport width. Two source shapes exist: a Design-canvas artboard (`.dc.html`) needs its editor scaffold stripped first (the `./support.js` line, the `<x-dc>`/`<helmet>` wrapper, the trailing `<script type="text/x-dc">` block) to leave plain HTML; a live-rendered page (for example a saved mermaid.js ERD) is already standalone — for those, crop to the rendered `<svg>`'s own bounding box plus a small pad, not its container. When a diagram compares two sources side by side, give each source a distinct, consistent palette so they read apart at a glance.
- Migrations (`supabase/migrations/`, and each extension's `migrations/`) are applied with `semi migrate`, which records them. Never edit a migration once it has been applied; add a new one. A change that removes something the deployed site still reads is two migrations: one that adds the new thing, then, after the site that uses it is deployed, one whose first line is `-- semipress: contract` that drops the old thing. `semi publish` refuses to run against a tracked database that is behind.
- Reader-generated data (comments, private reactions and notes, questions, testimonials, subscribers) lives only in Supabase, never in the Markdown files. Comments, reactions and questions share one `comment` table (visibility public|private, reaction_key, kind comment|question). Reaction labels are defined in site.yml and synced to `feedback_reaction`.
- Profiles: full_name, unique handle, uploaded photo (Storage `avatars` bucket, JPG/PNG/WebP up to 2 MB, cropped square, 256 px; fallback to Google photo or initials). No avatar_url field.
- @mentions (comments extension) in public comments only (never private notes): autocomplete by name/handle, stored in `comment_mention` (comment_id, profile_id), email to the mentioned reader unless notify_on_mention is off.
- Comments (planned extension) are anchored to paragraphs. Visibility is public or private, and private feedback starts with a reaction from site.yml. Post-level questions use kind=question. Sign-in is required. RLS enforces privacy.
- Testimonials (planned extension): anyone can submit (name and text required, title and company optional), protected by Turnstile, a honeypot and a rate limit. The author approves them in the Studio.
- Email v1: newsletters are sent from an external provider such as Substack, not from the site. The Studio's "Copy for the newsletter" action copies a generated email version (default: the full post; a teaser toggle gives the summary, one diagram PNG and a link to the site) to paste into the provider's editor (for example Substack's), using only plain semantic HTML that editor keeps (no custom CSS): prompt blocks become code blocks or blockquotes, and diagrams become a `<figure>` with an `<img>` (public PNG URL) and a centred, italic `<figcaption>`. The email should look like the post does in the editor and on the site: whenever you change how the editor or site styles content (captions, quotes, prompts, code, images), make the matching change in `renderEmailHtml` (`cli/src/content/render-email.ts`) in the same piece of work, within what the provider's editor keeps. Subscribe boxes are a custom-styled form (matching site design) that GETs `subscribe_url` from `site.yml` with the reader's `email`; the box is hidden when no URL is set. Extensions send transactional mail with `ctx.sendMail`, one recipient per call; contact lists and sending to a list are not in v1. Site accounts and newsletter subscriptions are separate; nobody is auto-subscribed. `subscriber`/`email_send` tables and Resend Broadcasts are deferred until email leaves the external provider.
- robots.txt allows search crawlers and blocks training crawlers (Google-Extended, GPTBot, ClaudeBot, CCBot).
- Writing conventions (entity naming, code formatting, quote style) live in `writing-style.md` in the content folder. When importing a Google Doc into a post, read it and apply it to formatting only; never rewrite the author's wording.

## Build order
1. Spikes: Tiptap round-trips existing Markdown with no diff; a Claude Design standalone HTML export (or Claude Code handoff) renders to a clean, cropped PNG; email output survives pasting into the newsletter provider's editor (tested with Substack's).
2. Content pipeline + schema + `semi publish`.
3. Public site.
4. Studio.
5. Readers (core auth and profiles), then the comments and testimonials extensions.
6. Email v1: copy-for-newsletter, custom-styled subscribe form, Resend transactional only.
7. Launch: point the custom domain at the new host and set up redirects for the previous platform's URLs (for example Substack's).
