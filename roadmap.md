# Roadmap

Deferred items and future improvements surfaced while designing/building
each phase. Not required for the current ship — tracked here so they don't
get lost.

## Rendering

- **On-demand ISR.** Have `semi publish` call a revalidate webhook
  (`/api/revalidate`, bearer-token protected) right after a successful sync,
  instead of relying on time-based ISR alone (currently revalidate every
  5 minutes). Upgrade once a few minutes of staleness actually matters.

## Design system

- **More theme options.** Later, beyond the first version: a code font, a
  link colour separate from the accent, the background of quotes and prompt
  blocks, font sizes, and the width of the reading column.

## Dependencies

- **`web/` npm audit findings (postcss, postcss-selector-parser).** `npm
  audit` flags one high-severity (`postcss` ≤8.5.22, XSS/path-traversal
  advisories) and three moderate findings, both transitive, build-time-only
  dependencies bundled inside Next.js's and Tailwind's own tooling — they
  process trusted, repo-local CSS at build time, never user-supplied
  content, so real-world risk is low for this app's threat model (unlike
  the `sharp` CVE fixed in `cli/`, which processed arbitrary files at
  runtime). The only fix path is `npm audit fix --force`, which forces a
  breaking Next.js 15→16 major bump — revisit alongside a deliberate
  Next.js 16 upgrade later, not as a one-off dependency patch.

## Content model

- **`topics`.** No column/table exists yet (0001 explicitly deferred it).
  Add it, sync it from frontmatter, then build `/topics/<slug>` pages and
  topic chips on the post page.
- **Per-post `author`.** The byline is a single site-wide `author` from
  `site.yml`, guest posts included (the Site tab's Author hint says so). The
  post frontmatter `author` is parsed but not persisted. Add a
  real per-post `author` column + sync it once guest posts are a real need.
- **Folder/slug mismatch warning.** Posts stay at `posts/<folder>/post.md`
  (the folder holds per-post promo material and video assets). Name the
  folder after the slug; the URL comes from frontmatter, so the two can
  drift. Make `semi publish` print a warning (never block) when the folder
  name differs from the slug, in both plain and `--json` output. There is no
  warnings channel in the CLI yet, so this needs one.

## Extension points

Small seams that let a downstream project (a hosted service, team features)
add behaviour without editing core files. Cheaper to add now than after the
code grows.

- **Pluggable sync target.** `semi publish` writes straight to Postgres and
  Storage through one connection. Put the "write a post/page/series/site row"
  and "upload an image" steps behind a small interface, with the current
  direct-to-Supabase path as the default, so a different transport (for
  example an authenticated API) can replace it without forking the CLI.
- **Per-post `author`.** See Content model. Multi-author setups depend on it.

## Before a publication goes live (Phase 7)

- **Configurable redirects in `site.yml`.** A `redirects` list (`from`,
  `to`, with path params) so a publication moving from another platform keeps
  its old URLs working. For a Substack publication that means `/archive` to
  `/`, `/subscribe` to the subscribe box, and `/s/:section` to a series or
  page; Substack's post URLs already match `/p/<slug>` as long as the post
  keeps its slug. Without redirects those links 404 (or fall through to the
  `[slug]` page route, which queries Supabase). This only works when the
  publication keeps its domain and points it at Semipress: if it moves to a
  new domain, requests for the old URLs never reach Semipress and have to be
  redirected on the old platform or domain, which Substack doesn't support
  for individual paths. Links on the platform's own subdomain (for example
  `yourname.substack.com/p/...`) keep working on Substack. Document this
  caveat in the user docs when the feature ships.
- **Sanitize rendered HTML before any guest/untrusted authoring.**
  `cli/src/content/render-html.ts` sets `allowDangerousHtml: true`, so raw
  HTML in Markdown reaches `dangerouslySetInnerHTML` (post body, page body,
  homepage creator bio) unsanitized. Fine while the author is the only writer; add a
  sanitize step (e.g. `rehype-sanitize` with an allowlist for the custom
  directive output) before guest posts or any reader-supplied Markdown.
- **Privacy Policy and Terms of Service.** Each publication needs its own,
  as ordinary pages (`pages/privacy.md`, `pages/terms.md`) linked from the
  footer. They must match what the site does: today no accounts, no
  analytics, and newsletter signup handled by Substack (or another provider).
  Update them before shipping accounts, comments, or analytics. Consider
  shipping starter templates.
- **Root layout resilience.** Every route, including 404s, now awaits
  `getSiteSettings()` in the root layout. If Supabase is down, nothing
  renders and there is no `global-error.tsx`. Add one, and decide on a
  static fallback for the navbar.

## Public site, later specs

Built: homepage, `/p/<slug>`, `/series/<slug>`, generic `/<slug>` pages,
navbar, subscribe box, per-page titles. Still to build: `/topics/<slug>`,
`/links`, `/testimonials`, `/feed`, `/p/<slug>.md`, `/llms.txt`,
`/go/<id>` sponsor redirect, sitemap.xml/robots.txt, custom domain.

- **Richer footer.** Today it is a copyright line plus a row of links from
  `site.yml`. Later: social links, an RSS link once `/feed` exists, and a
  newsletter blurb if wanted.
- **Navbar right-hand slot.** Reserved but empty (desktop only) — becomes
  the auth/user-settings area in Phase 5.
- **Hidden-for-now copy.** Post-list subtitles are still authored and synced
  to the DB but the web app no longer fetches or renders them. Re-enable by
  selecting the column again and rendering it.
- **A real author bio.** `creator_bio` is a short line under the publication
  description. A fuller author bio (photo, links, shown on posts or an author
  page) can come later, alongside per-post authors.
- **Series nav link is hidden for now** (removed from `site.yml`'s nav and
  footer; the route still works). When re-added, note the nav active state is
  exact-match only and the link points at one specific series, so it won't
  highlight on `/p/<slug>` pages in that series. Revisit with a real `/series`
  index.
- **Dates use the server's timezone** (`PostListItem`, `PostHeader`).
  Pin an explicit timezone so a post's date can't shift by region.
- **Open Graph / social images** and a proper multi-size favicon set (only a
  single `images.favicon` is supported).
- **Old site-asset cleanup.** Each changed logo/icon/favicon uploads a new
  hash-named file to the `site-assets` bucket; old ones are never deleted.
- **Tests depend on the live publication.** `web/test/` and `web/e2e/` assert
  against one publication's real content (its title, post slugs, subscribe URL,
  author bio) in the production database, so they can't run for anyone else.
  Move them onto fixture content seeded into a throwaway project.

## Studio (Phase 4)

Built: slice 1 (post list, post editor, Suggest metadata, publish, commit and
push), the theme, slice 2 (pages, series, site settings with a live preview)
and Copy for the newsletter; see `docs/specs/`. Still to do:

- **Make diagram.** Select text, run headless Claude Code with the selection,
  the post and the style brief, write a flat SVG to `diagrams/<topic>/`,
  insert the `::diagram` line, refine with follow-up prompts and keep versions;
  "Open in Claude Design" as the fallback (CLAUDE.md, Key behaviours). The
  brief takes the font, text colour and accent from `site.yml`'s `theme`
  (tints 25% colour, 75% white) and the rest from `diagram-style.yml`.
- **Rich editor (Tiptap).** The round-trip spike collapsed `:::prompt` blocks
  onto one line, so it needs custom nodes for the directives first.
- **Rename a post's folder** to match a changed slug (the editor only warns
  today).
- **Approve testimonials** (Phase 5, once readers can submit them) and
  **import a Google Doc** into a post (see documentation.md's writing
  workflow).

- **Create a series from the post editor, and delete pages or series in the
  Studio.** Left out of slice 2: deleting needs the same "remove from the
  site" decision as posts (below).
- **Remove a post from the site.** Sync never deletes rows, so a post whose
  file is gone stays in the database, and the Studio only deletes drafts.
  Decide how a removed post should behave (hidden, or deleted along with its
  comments and reactions) and add it to `semi publish`, then let the Studio
  delete published posts.

## Newsletter copy (Phase 6)

Copy for the newsletter is built (`docs/specs/2026-12-07-copy-for-newsletter-design.md`).
Decided against or left for later:

- **Check a real paste in Substack's editor.** The build order's email spike:
  paste one Full post copy into a Substack draft and confirm quotes, images,
  captions (now a `<figure>`/`<figcaption>`, centred) and code blocks survive. Adjust `renderEmailHtml` if they don't.
- **An issue that wraps posts.** A newsletter email with its own subject and a
  personal note, then one or more posts. It needs its own editor; only if the
  need shows up.
- **"Opening + keep reading" teaser.** Considered as a replacement for the
  summary teaser (the post up to its first `##` heading, then a link); not
  chosen. The teaser stays a short blurb for mentioning a post in another
  issue, and Full post is the default.
- **Videos in the email.** When the site renders `::video`, an email shows its
  thumbnail linking to the post (CLAUDE.md).
- **Sync `site_url`.** It's only read by the Studio today; add a column when
  the RSS feed, sitemap or social previews need it.

## Readers & comments (Phase 5)

- Comment margin, "+Comment" hover UI, sponsor banner, "Got a question?",
  "all comments" list — deferred per the plan's own phase boundaries. The
  v1 post page ships without this chrome; it's layered on in Phase 5.

## Diagramming

- **JointJS for diagram rendering.** Considered as a renderer alongside
  mermaid.js in the Playwright crop pipeline — it draws to SVG, so the same
  crop-to-bounding-box approach would work. Upside: a generic graph model
  that could cover flowcharts/architecture diagrams as structured JSON
  instead of freehand SVG, which would be more reliable for Claude to
  generate and easier to keep on-style than hoping freehand SVG follows
  `diagram-style.yml`. Downside: JointJS Core is built for interactive
  editors (drag, select, link-routing UI), none of which is needed for a
  one-shot static render, and it ships no pre-built diagram types (UML/ERD/
  org-chart shapes are JointJS+, the paid tier) — each diagram type would
  need its own layout/shape logic written by hand. Not adopted now: mermaid
  covers ERDs and the Claude Design/Claude Code SVG flow covers everything
  else. Revisit only if a specific diagram type mermaid can't express comes
  up and Claude's freehand SVG keeps failing style-guide compliance.
- **Pan/zoom SVG diagram viewer.** Diagrams are flat PNGs today, so zooming
  into a specific table on a dense ERD means zooming the whole page. Design
  (not yet written up as a spec): scope to diagrams that have a real
  rendered `<svg>` behind them — mermaid ERDs rendered via the `#erd` host
  (7 of today's 11 diagrams) plus literal `.svg` sources via
  `renderSvgFile` — never the Design-canvas `.dc.html` artboards, which
  have no vector SVG to capture. Keep the inline PNG in the post body
  unchanged (so the newsletter-email `<img>` path is untouched); clicking an
  eligible diagram opens a pan/zoom SVG view (`svg-pan-zoom` library)
  instead of today's plain enlarged-PNG lightbox, falling back to the PNG
  lightbox if the SVG fetch fails. Needs: `render-diagram.ts` to also
  return the live-rendered/raw SVG text, a nullable `diagram.svg_url`
  column, a second Storage upload per diagram, and a `data-svg-url`
  attribute threaded onto the `<figure class="diagram">` tag so the public
  site knows which diagrams qualify. The homepage/navbar/series page work
  it was waiting on has landed, so this is ready to pick up next.

## Testing & tooling

- **DB-gated tests run against the live production Supabase.** There is no
  local Supabase/Docker, so `cli/test/*` and `web/test/*` hit the real
  database. They use disposable slugs (or snapshot/restore for the
  `site_setting` singleton), but a crash or Ctrl-C mid-run can leave test
  data behind. Move to a separate Supabase project or schema for tests.
- **E2E needs port 3000 free** (or a server from *this* worktree on it):
  Playwright's `reuseExistingServer` silently reuses whatever is listening,
  including a stale server from another checkout.
