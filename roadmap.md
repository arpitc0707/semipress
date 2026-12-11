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
- **Dark mode in the Studio.** About a day, with no open decisions. The
  Studio's own interface gets a dark palette, following the Mac's appearance
  setting. It is separate from the site's theme, because the Studio's chrome
  isn't the site. Most components already use the four colour variables
  (`ink`, `paper`, `accent`, `muted`) and flip with them. About 90 fixed
  colours need named roles (surface, danger, warning) with light and dark
  values: `bg-white` panels and inputs, `text-white` on buttons, the red and
  amber of errors and warnings. The `globals.css` dropdown chevron and
  default border colour need the same treatment. Previews (the post preview,
  the Site screen's live preview) keep showing the site in its own look.
- **Dark mode on the site.** Decide these first:
  - **Switching:** follow the reader's system setting (simplest; pages stay
    cacheable and never flash the wrong theme), or add a toggle (stores the
    choice and needs a small inline script against the flash).
  - **Colours:** opt-in from `site.yml` (for example `theme.dark.colors`,
    editable in Studio → Site → Theme), so a publication stays light unless
    its author sets dark colours. The sync's contrast check warns on
    unreadable pairs.
  - **Diagrams:** the PNGs are light. Start with a light card behind them
    (padding, rounded corners). A dark render of every diagram, with a dark
    variant of `diagram-style.yml`, is the costlier alternative.
  - **Logo and icon:** a dark-on-light logo disappears on dark, so add an
    optional `images.logo_dark` (and icon).
  - **Everything else:** prompt blocks, quotes, code and the subscribe box use
    the variables, so they mostly follow; check each. Emails and the
    newsletter copy stay light.

## Dependencies

- **`npm audit`: two moderate findings left (`@tailwindcss/typography`,
  `postcss-selector-parser`).** Reduced from seven on 2026-12-11. A root
  `overrides` entry in `package.json` pins the `postcss` inside Next to
  `^8.5.34`, which removed the high-severity finding (drop the override once
  Next ships a fixed `postcss`), and upgrading `node-html-parser` to 9 removed
  the `css-what` findings. What remains: `@tailwindcss/typography` (latest,
  0.5.20) pins `postcss-selector-parser` 6.0.10, the patched versions are 7.x,
  and npm wouldn't apply an override for it (the package went missing and the
  build broke, so the override was dropped). Both are build-time tooling that
  only reads this repo's own CSS, never user-supplied content, and npm's
  suggested fix is a downgrade. Revisit when typography updates its
  dependency.

## Content model

- **`topics`.** No column or table exists yet.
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
- **Books, and other pre-built content types.** Series stays as it is. The
  direction is pre-built types, not author-defined ones: the primary audience
  doesn't need to define types, and a developer who wants one can self-host
  and change the code. Books come next, the second most useful type and one
  Substack writers keep asking for. A book *owns* its chapters (a series
  *groups* posts that stand alone): nested addresses, kept off the home page
  and feed, with a table of contents, next/previous links and a landing page;
  chapters reuse the post machinery. Several books with configurable words
  and address could also serve a documentation site. Renaming "series" and
  custom types are shelved. Topics are low priority. Open: building types as
  extensions on a "content kind" seam (the core's parse and block-id
  pipeline, the Studio editor and the sitemap, feed and newsletter copy made
  available to extensions). The seam would cover every type, series included.
  It is not built before the public launch; the extension API is experimental
  until then. The reasoning, options and open questions are in
  `docs/content-types-brainstorm.md`.
- **Top-level series addresses.** An option for series to live at
  `/<slug>` instead of `/series/<slug>`: shorter and brand-like, at the cost
  of sharing one namespace with pages and reserved slugs (the sync must
  refuse clashes), riskier renames, and checking series before the
  previous-site fallback.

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
- **Extensions platform** (v1 built 2026-12-10; design in
  `docs/specs/2026-12-10-extensions-platform-design.md`). Still to build, each
  with the first extension that needs it: Studio server handlers (§14a),
  top-level route prefixes (§14b), post-page slots (§14c), reader context and
  mail (§14d). Later: extension buttons in the Studio editor; a Studio settings UI for
  extensions; members-only extension content; a registry; publishing
  `@semipress/extension-api` to npm (until then, extensions depend on it by
  Git URL or local path).

## Database migrations (follow-ups to `semi migrate`)

`semi migrate` shipped 2026-12-11 (see `docs/specs/2026-12-11-semi-migrate-design.md`).
Three small things were left out on purpose. None is a bug and none is
scheduled; they fit naturally with a `semi doctor` command, which would report
the migration state anyway.

- **Say so when contract migrations are waiting.** `semi doctor` now reports
  them. `semi publish` still ignores held-back contract migrations, so a writer
  who has deployed the new site but forgotten `semi migrate --contract` gets no
  reminder at publish time. Add a non-blocking publish warning ("N migrations
  are waiting for `semi migrate --contract`"), which could also show the
  changed-file warnings `semi migrate` prints.
- **Clean up after `semi extension remove`.** It leaves the removed extension's
  rows in `semipress_migration`. They no longer warn, but they stay. Offer to
  delete them (and, if the writer wants, the extension's tables, which are never
  touched today).
- **A first run that fails partway counts as "in use".** If core migrates and
  then an extension's migration fails on a brand-new database, the next run
  holds back any contract migration, though no site was ever deployed. It is
  documented. Treat a database as in use only when its tracking rows predate the
  current run's start by a finished run, if it ever causes confusion.

## Post images (follow-ups)
- Clean up images in the `post-images` bucket that no post uses any more
  (they're named after their contents, so they only add storage).
- SVG images and reference-style `![alt][ref]` images; a warning for the latter.
- Resize or compress large images on publish; add width/height to the `<img>`.

## Before a publication goes live (Phase 7)

- **Configurable redirects in `site.yml`.** Substack's common addresses are
  covered by `previous_site_url` (shipped 2026-12-08: any address the site
  doesn't have goes to the same address on the old site, and `/subscribe` to
  the subscribe URL; see documentation.md, *Links to a previous site*). Still to
  do: a general `redirects` list (`from`, `to`, with path params, joining the
  `redirect` table) for anything else, such as sending `/s/:section` to a
  series here. Substack's post URLs already match `/p/<slug>` as long as the
  post keeps its slug. Without redirects those links 404 (or fall through to the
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

## Public site, later specs

Built: homepage, `/p/<slug>`, `/series/<slug>`, generic `/<slug>` pages,
navbar, subscribe box, per-page titles, link previews, canonical addresses,
`/feed` (RSS), `/p/<slug>.md` and `/llms.txt` (2026-12-09). Still to build:
`/topics/<slug>`, `/links`, `/testimonials`, `/go/<id>` sponsor redirect,
custom domain, a `.md` version of pages, and `llms-full.txt` if agents ask for
it. (sitemap.xml and robots.txt shipped 2026-12-08.)

- **A visible "Updated" date, and an author-set one.** Posts tell search
  engines their last-modified time (`updated_at`, structured data), but any
  edit bumps it, even a typo fix, and Google discourages changing a post's
  date for small edits. Add a frontmatter field for the date of the last
  meaningful update (like `publish_at` for the publish date), use it for
  `dateModified`, and show "Updated <date>" under the post's date when set.

- **Optional search title for posts.** A post's title is also its title in
  search results. If a headline is too clever or long for search, add an
  optional field that falls back to the title (like Substack's "SEO title").
  Not needed while titles are descriptive and under 60 characters.

- **Scheduling.** `status: scheduled` with a `publish_at` date is accepted
  but does nothing yet (the post stays off the site). Cheapest version: the
  site treats a scheduled post as published once its date has passed, so it
  appears within the usual five-minute refresh, with no extra service. Until
  then `publish_at` only overrides the date shown (see documentation.md,
  *Status and publish date*), and the Studio hides Scheduled.

- **Richer footer.** Today it is a copyright line plus a row of links from
  `site.yml`. Later: social links, an RSS link to `/feed`, and a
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
Copy for the newsletter, renaming and removing posts, pages and series (one
`redirect` table), and Make diagram; see `docs/specs/`. Still to do:

- **Diagram follow-ups.** Make diagram is built
  (`docs/specs/2026-12-08-make-diagram-design.md`). Still to do: a publish-time
  warning when a diagram breaks the style guide; theme fonts that aren't on
  Google Fonts in generated diagrams; reconciling Part 1's mermaid pages so
  Refine can read them.
- **Rich editor (Tiptap).** The round-trip spike collapsed `:::prompt` blocks
  onto one line, so it needs custom nodes for the directives first.
- **Approve testimonials** (Phase 5, once readers can submit them) and
  **import a Google Doc** into a post (see documentation.md's writing
  workflow).

- **Rewrite site.yml links when a page is renamed.** Renaming a page leaves
  nav and footer links on the old address, which redirects; the Studio could
  update them in the same commit.
- **Warn before removing a post that has comments.** Removal deletes the
  row; once comments exist they go with it (cascade). The publish preview
  should say how many.

### From idea to promotion

The goal for the Studio is to cover the whole path, from idea through
writing and publishing to promotion. Two pieces are missing, one at each end:

- **Ideas.** One Markdown file of ideas (`ideas.md` at the top of the
  content folder, never synced), which the Studio shows as an interactive
  list. The file stays readable and editable by hand, in the shape an ideas
  doc naturally takes: `##` headings group ideas (a series candidate, a
  theme), a paragraph under a heading describes the group, and each idea is
  a table row whose first column is the title and whose `Status` column is
  one of `idea`, `outline`, `drafting` or `published`; any other columns are
  notes. In the Studio you add, edit, regroup and re-status ideas, and
  **Start a draft** creates `posts/<slug>/post.md` (status draft, the notes
  carried over as a comment) and sets the idea to `drafting` with a link to
  the post; publishing it sets `published`. Saving rewrites only the rows
  that changed.
- **Social posts.** Write promotion posts for a published post from inside
  the Studio, LinkedIn first and other networks later. **Suggest a LinkedIn
  post** drafts one from the post body, in the author's voice, with headless
  Claude Code (`claude -p`, the author's own plan, no API key, as Suggest
  metadata does). Drafts are
  saved next to the post (for example `posts/<folder>/social/linkedin.md`)
  with a Copy button, and each network's limits are shown as counts.
  Posting through each network's API comes later, if ever: it means app
  review and OAuth tokens on the author's machine, so copy and paste comes
  first. Open: a post-to-post history (what was shared where, when);
  scheduling.

## Newsletter copy (Phase 6)

Copy for the newsletter is built (`docs/specs/2026-12-07-copy-for-newsletter-design.md`),
and a Full post copy pastes cleanly into Substack's editor (checked
2026-12-08). Decided against or left for later:

- **Tables as images in email.** Tables are sent as bulleted lists, which
  read poorly for wide tables. A per-table option to render one as a PNG
  (like a diagram, with its text as alt text) would cover those.
- **An issue that wraps posts.** A newsletter email with its own subject and a
  personal note, then one or more posts. It needs its own editor; only if the
  need shows up.
- **"Opening + keep reading" teaser.** Considered as a replacement for the
  summary teaser (the post up to its first `##` heading, then a link); not
  chosen. The teaser stays a short blurb for mentioning a post in another
  issue, and Full post is the default.
- **Videos in the email.** When the site renders `::video`, an email shows its
  thumbnail linking to the post (CLAUDE.md).

## Email sending (Phase 6)

One-at-a-time sending is built (`docs/specs/2026-12-10-email-sending-design.md`).
Later:

- **Sign-in emails.** Supabase Auth sending through Resend's SMTP, with
  templates generated from `renderMailLayout` (built with sign-in).
- **`sendMail` in Studio server handlers** (with extensions §14a). The key goes
  in `cli/.env` and `semi studio` passes it through, optional, like the
  database credentials. Without it, anything that sends shows "Email isn't set
  up" and sends nothing.
- **Contact lists.** Adding people to a Resend list (for example a waitlist) so
  you can email them all from Resend's dashboard.
- **Sending to a list from the Studio**, with `subscriber`/`email_send`
  tables, only if newsletters leave the external provider.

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
