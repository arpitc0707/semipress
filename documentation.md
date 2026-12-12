# Documentation

Living reference notes for how parts of Semipress work, beyond what's
already covered in `CLAUDE.md` (non-negotiables, stack, content folder
shape) and `roadmap.md` (deferred ideas). See `CLAUDE.md` for the full
plan link before making structural changes.

## What's built so far

Status as of 2026-12-08. Phases from `CLAUDE.md`'s build order: spikes (1),
content pipeline + schema (2) and the public site (3) are built. The Studio
(4) edits posts, pages, series and every `site.yml` setting including the
theme, renames and removes posts (old slugs redirect), makes diagrams from a
selection with Claude Code, publishes, commits and pushes (see
[The Studio](#the-studio)); the rich editor is still to come. Of email tooling (6), Copy for
the newsletter is built, and a Full post copy pastes cleanly into Substack's
editor (checked 2026-12-08, centred diagram captions included). Readers/comments (5) and launch (7) are not built.

### Content pipeline (`cli/`)

The `semi` CLI is the only writer to the database. Commands: `semi publish`
(with `--dry-run`, `--json`, `--content-dir`) and `semi schema`. It syncs, in
order: series, `site.yml`, posts, pages. Every sync is hash-gated, so
re-running on unchanged files is a no-op.

- **Posts** — frontmatter + Markdown (with the custom directives) rendered
  to HTML; referenced diagrams are rendered to PNG by Playwright, cropped to
  their content box, watermarked, and uploaded to the `diagrams` Storage
  bucket. A post's hash covers the post and every diagram it references.
- **Post images** — a picture stored next to its post (`posts/<folder>/images/photo.png`)
  and written as plain Markdown, `![alt](images/photo.png)`. `semi publish`
  checks each one (it must be inside the post's own folder, a PNG, JPG, GIF, WebP
  or AVIF file, and at most 10 MB; a dry run reports a problem), uploads it to the
  public `post-images` bucket under a name made from the file's contents, and
  publishes the post (its HTML and `body_md`) with the public address. An
  unchanged image isn't uploaded again, and replacing only an image's bytes
  republishes the post. Web images (`https://...`) are left alone. The Studio's
  preview shows local images from your folder, and "Copy for the newsletter" uses
  the public addresses (and warns until you've published). Images you stop using
  stay in the bucket. Not yet supported: SVG images and reference-style
  `![alt][ref]` images.
- **Pages** (`pages/*.md`), **series** (`series/*.yml`) and **`site.yml`**
  (site title, hero headline and publication description, nav, creator bio).
- **Validation** — slugs must be lowercase letters, digits and hyphens;
  posts and pages may not use a reserved slug (`p`, `series`, `topics`,
  `feed`, `api`, `go`, `ext`; `ext` is new with extensions, so rename an
  existing page whose slug is `ext`); series need a valid slug and a title; `site.yml`
  needs `site_title` and `hero.headline`; `hero.subheadline` (string), `nav`
  (list of `{label, href}`), `creator_bio` (string; its old name `bio` is
  still accepted, but not both) and `footer` (`copyright` string, `links` list
  of `{label, href}`) are optional. Problems raise a `ValidationError` even
  on a dry run.
- **Shared helpers** live in `cli/src/sync/shared.ts` (`sha256`, slug checks,
  `SyncAction`). The four sync modules intentionally stay separate: posts
  hash diagrams and check the series, series compare fields instead of a
  hash, and `site.yml` is a singleton row, so a shared "sync engine" would
  save about six lines and cost clarity.
- **jsonb gotcha** — the DB client runs with `prepare: false`, so a jsonb
  column must be written with `sql.json(value)` / `tx.json(value)`, never
  `JSON.stringify(...)` (that stores a JSON string scalar instead of an
  array/object). Plain text columns take plain values.

### Database (`supabase/migrations/`)

The schema is one file, `0001_initial_schema.sql`: the content tables (`series`,
`post`, `diagram`, `post_diagram`, `page`), the `site_setting` singleton
(`id = 1`, everything `site.yml` sets, including the theme CSS, the email
settings and the creator bio), `redirect` (one table for the old addresses of
posts, pages and series: old path → exactly one of `post_id`, `page_id`,
`series_id`, each a real foreign key with on delete cascade; see *Renaming and
removing*), `extension_setting` (see *Extensions*), the read-only row-level
security policies, and the `diagrams`, `site-assets` and `post-images` public Storage buckets (the last from migration 0002).
On 2026-12-11, before the first release, it replaced the first seventeen
migrations. Both the old chain and the hosted project give exactly this schema
(compared column by column, constraint by constraint and policy by policy; the
only extra on the hosted project is Supabase's own `rls_auto_enable` helper
function), so a database set up from the old files needs no change beyond a one-time
`semi migrate --baseline` (the hosted project was baselined on 2026-12-11).

From now on a schema change is a new numbered file, never edited once applied.
`semi migrate` applies them (see *`semi migrate`* below), and `semi publish`
stops with a clear message if the database is behind. A change that removes
something the deployed site still reads is done in two steps: add the new
thing first, then, once the site that uses it is deployed, drop the old one, so
the site never breaks in between (a *contract* migration, held back until you
ask for it). There is no local Supabase project for tests; run the DB-gated
tests against a throwaway local Postgres (see *Tests*), never a live
publication's database.

### Public site (`web/`)

Next.js 15 App Router, server components, ISR (`revalidate = 300`).

| Route | What it renders |
| --- | --- |
| `/` | Hero (headline, publication description, creator bio), subscribe box, divider, 20 most recent posts |
| `/p/<slug>` | Post: header, reading time, TOC + series sidebar, body (diagram lightbox, prompt copy buttons), prev/next footer |
| `/series/<slug>` | Series title, blurb, ordered "Part N" post list |
| `/<slug>` | Generic page from `pages/*.md` (e.g. `/about`); 404s if unknown |

- **Data layer** — `lib/site.ts`, `lib/posts.ts`, `lib/series.ts`,
  `lib/pages.ts` talk to Supabase with the anon key (RLS-gated reads).
  Functions called from both `generateMetadata` and the page body are
  wrapped in React `cache()` so each request issues one query.
  `lib/post-list.ts` holds the shared row-to-list-item mapping used by the
  homepage and series page.
- **Titles** — the root layout sets a title template (`%s | <site_title>`),
  and the post, series and page routes set their own titles/descriptions.
- **Post page layout** — a full-width grid (same `px-6` gutter as the
  navbar) with columns `1fr | 680px | 1fr` from `xl` up: the Contents/series
  sidebar sits flush at the left edge, in line with the navbar, and the
  article stays centred. Below `xl`, Contents is a button that opens a sheet.
- **Share button** — centred under the last paragraph, above the footer
  divider. It only copies `<origin>/p/<slug>?utm_source=share&utm_medium=copy_link&utm_campaign=<slug>`
  to the clipboard and shows "Copied!" for two seconds (no share sheet, no
  description text).
- **`<main>` landmark** lives in the root layout; the post page's content
  wrapper is an `<article>`.
- **Tokens** — the default colours and fonts are defined once in
  `app/globals.css` (`ink`, `paper`, `accent`, `muted`; Source Serif 4 +
  Inter). A publication's `theme` in `site.yml` overrides them: the root
  layout adds `site_setting.theme_css` as an unlayered `<style>` block, which
  wins over Tailwind's layered styles. No theme, no block.

### Navbar behaviour (`components/nav/`)

- Below `sm` (640px): left-aligned wordmark only; the square icon and the
  reserved right-hand slot are hidden.
- `sm` and up: three columns — icon, centred wordmark, an empty slot
  reserved for the future auth/user-settings area.
- The wordmark never scales proportionally (`max-w-none shrink-0`) —
  Tailwind's preflight sets `img { max-width: 100% }`, which is what squished
  it before. It is 32px tall below `sm` (with a `px-4` gutter, so it fits
  down to 320px wide) and 40px from `sm` up; an e2e test checks there is no
  sideways scroll at 320px and 375px.
- The logo and icon images come from `site.yml` (`images.logo`,
  `images.icon`); with no logo the navbar shows the site title as text, and
  with no icon the slot stays empty. A permanent home link comes first (label
  from `home_label`, default "Home"), then the `site.yml` nav (deduped by
  href). Full-width rules sit above and below the row; the active link gets
  `aria-current="page"` and a marker positioned on the bottom rule
  (`-bottom-2.5` in `NavLinks.tsx` must match `py-2.5` in `Navbar.tsx`).

### Footer (`components/Footer.tsx`)

Configured in `site.yml`:

```yaml
footer:
  copyright: "My Publication"   # renders as "© <current year> My Publication"
  links:
    - label: "About"
      href: "/about"
```

Both keys are optional; with neither, no footer renders. The live footer
links to About, Privacy Policy (`/privacy`) and Terms of Service (`/terms`);
those two are ordinary pages (`pages/privacy.md`, `pages/terms.md` in the
content repo) and are currently drafts. "Series" is intentionally left out of
both the nav and the footer for now (the `/series/<slug>` route still works)
— re-add it by listing it in `site.yml`. Stored in
`site_setting.footer` (jsonb) and read by the root layout. The layout is a
full-height flex column (`min-h-screen`, `<main class="flex-1">`), so the
footer sits at the bottom of short pages like the 404. The post page's own
`<footer>` (Share/prev-next/subscribe) lives inside the `<article>`, so
e2e tests target the site footer as `body > footer`.

### Subscribe box (`components/Subscribe.tsx`)

Used on the homepage and in every post's footer, bare — no container box or
heading (it replaced Substack's iframe embed). A plain HTML form: `GET
<subscribe_url>` (from `site.yml`, for example
`https://yourname.substack.com/subscribe`; the box is hidden when it is
absent) with the reader's `email`, opened in a new tab. Substack's own
subscribe page pre-fills the email (verified in its raw HTML), and the reader
finishes the signup there. Other providers work the same way if their
subscribe page accepts an `email` query parameter. This replaced two rejected
options: Substack's iframe widget (can't be restyled) and posting to
Substack's undocumented `/api/v1/free` endpoint (unsupported, a reported 403,
and browser CORS would hide failures behind a fake "Subscribed!"). No
JavaScript is involved.

### Tests

`cli`: 279 tests, some of them DB-gated (they run only with
`SUPABASE_DB_URL`; parsing, rendering, email rendering, theme, diagrams, sync
modules, renaming and removing posts, extensions). The suite runs with `--test-concurrency=1` because the DB tests share one database. Point `SUPABASE_DB_URL` at a throwaway
database, never a live publication's: the DB-gated tests write rows. A local
Postgres set up with `semi migrate` works (all of the CLI's tests pass against
one), with a stub `storage.buckets` table, which the schema's bucket insert
needs and Supabase normally provides. The migrate tests each create and drop
their own database on that server. `studio`: 153
unit tests and 19 Playwright e2e tests (a global setup visits every page
once first, so a cold dev-server compile can't time out the first test) (see
[The Studio](#the-studio)). `web`: 55 unit tests (helpers, data layer and extension routes;
DB-gated ones need `NEXT_PUBLIC_SUPABASE_URL`). `packages/extension-api`: 6 and `packages/example-extension`: 3 unit tests (`npm test -w @semipress/extension-api`). `web` e2e: 25 Playwright
specs (post, homepage, series, generic page, navbar, footer, subscribe forms,
active nav, titles, asset loading, Contents position, Share
behaviour/placement, no sideways scroll on phones). Playwright reuses whatever is already listening on port 3000,
so make sure that is this worktree's server or nothing.

### Decisions worth remembering

- Content and branding (title, hero, nav, creator bio, footer, description, byline
  author, home label, subscribe URL, empty-state text, logo/icon/favicon and
  the diagram watermark) live in `site.yml`, never in component code. Every
  one of the newer fields is optional and falls back to something neutral or
  hides the element, so a fork never inherits another publication's branding.
  Publication-specific plans and house rules live in the content folder's own
  `CLAUDE.md`, not in this repo's.
- `hero.subheadline` is the publication description, shown under the homepage
  headline; `creator_bio` (Markdown) follows it. Post-list subtitles are not
  fetched or rendered by the web app; they are still authored and synced, and
  re-enabled by adding the column back to `lib/post-list.ts`. The post page's
  own header subtitle is still shown.
- Raw HTML in Markdown is rendered unsanitized (see "Before a publication goes live" in
  `roadmap.md` before accepting guest posts).

## Guided setup

For a writer with no technical background, setup is a conversation with Claude
Code. The README's "Start here" has a prompt to paste into Claude Code opened in an
empty folder; it downloads Semipress and follows the repo's
`.claude/skills/semipress-setup/SKILL.md`, one step at a time:

1. Check the tools (Git, Node.js 22.9+), with plain instructions to install them.
2. Download Semipress into `semipress/` in the writer's **home folder** (the folder
   Claude Code is open in, which they name after their publication) and copy in `setup/home/`: a `.claude/settings.json`
   that blocks reading `.env` files, and a `CLAUDE.md` of notes for the agent. The
   writer restarts Claude Code in that folder so the setting is active.
3. The writer creates their own Supabase project and types its keys into
   `semipress/cli/.env` and `semipress/web/.env.local` themselves: the agent never
   asks for a secret in the chat and never reads the files. `semi doctor` checks
   them without showing a value.
4. `semi migrate` creates the tables.
5. Two questions (publication name, author name), then `semi init` creates
   `content/` beside `semipress/`, with its own Git history.
6. The writer pastes the link to one of their own published posts and
   `semi import` brings it in (a placeholder post if they have none).
7. `semi publish`, then the site (http://localhost:3000) and the Studio start.
8. A last `semi doctor`, and what comes next (putting the site online, importing
   more posts, a domain).

Each stage is skipped when it's already done, so a writer can stop and say
"continue setting up Semipress". macOS only for now. Design:
`docs/specs/2026-12-11-guided-setup-design.md`.

## The `semi` CLI

`semi` is the only thing that writes to the database. It reads the content
folder and syncs it one way, from files to Supabase (database rows and Storage
images), and never writes back. Run it from the repo root (or `cli/`):

```bash
npm run --silent semi -- publish --content-dir <content-folder> --dry-run --json
```

What each part does:

- `npm run semi` runs the CLI's TypeScript source directly (no build step, so
  it can't be stale) and loads the credentials in `cli/.env`, such as
  `SUPABASE_DB_URL`. Without them the CLI stops with a `config` error. Copy
  `cli/.env.example` to start.
- `--silent` stops npm printing its own banner first, which would otherwise
  break `--json` output for scripts and agents. Optional for plain text.
- `--` tells npm that everything after it belongs to `semi`, not to npm.
  Wherever the docs or `--help` say `semi <command>`, type
  `npm run semi -- <command>`.
- `publish --content-dir <content-folder>` syncs everything in that folder:
  series, `site.yml`, posts and pages. Use an absolute path or `~/...`.
- `--dry-run` checks everything and reports what would change, but writes
  nothing. `--json` prints the result as structured data instead of text.

In help text, `<angle brackets>` mark a value you fill in and `[square
brackets]` mark something optional.

To publish for real, run the same command without `--dry-run`. Only changed
items are written (every sync is hash-gated), so re-running is safe.

| Command | What it does |
| --- | --- |
| `semi publish --content-dir <path> [--dry-run] [--json]` | Syncs the content folder to Supabase |
| `semi schema [--json]` | Prints the frontmatter fields and directives the CLI understands. No database needed |
| `semi migrate [--dry-run] [--baseline] [--contract] [--json]` | Brings the database to the schema this version expects (core and installed extensions) |
| `semi init --content-dir <path> --name <text> --byline <text> [--welcome-post] [--no-git] [--json]` | Creates a new content folder (`site.yml`, About page, `CLAUDE.md`, drafts and assets folders) and starts a local Git history. Only works on a new or empty folder |
| `semi import <url> --content-dir <path> [--slug <slug>] [--draft] [--json]` | Brings one of your own published posts (from Substack or any public page) into the content folder as Markdown, with its images stored beside it. Never changes the words |
| `semi doctor [--content-dir <path>] [--json]` | Checks your setup (tools, credentials, database, migrations, extensions) and says how to fix what's wrong. Read-only |

Every command accepts `--help`.

### What to expect

With `--json`, a successful run prints one object. This is a dry run where
nothing needs publishing:

```json
{
  "ok": true,
  "command": "publish",
  "dryRun": true,
  "series": [{ "slug": "my-series", "action": "unchanged" }],
  "site": [{ "slug": "site", "action": "unchanged" }],
  "posts": [{ "slug": "my-post", "action": "unchanged" }],
  "pages": [{ "slug": "about", "action": "unchanged" }],
  "summary": { "synced": 0, "unchanged": 4, "wouldSync": 0, "removed": 0, "wouldRemove": 0 }
}
```

- `ok: true` means every file validated. Check `summary` first.
- Each item's `action` is one of:
  - `unchanged`: the content matches what is already published, so nothing happens.
  - `would-sync`: dry run only. The item is new or changed and the real run
    would write it.
  - `synced`: real run only. The item was written.
  - `would-remove` / `removed`: posts only. The post's file is gone, so the
    real run deletes it from the site (`removed`). Check these before
    publishing for real.
  - A post item may carry `previousSlug` when its slug changed; the old
    address redirects to the new one.
- In `summary`, `wouldSync` (dry run) and `synced` (real run) count what
  changes. **`0` means there is nothing to publish.** After a real run, expect
  `synced` to match what the dry run's `wouldSync` said.
- A post counts as changed when its text or any diagram it references changed.
  Changing the watermark image re-renders every diagram.

#### Status and publish date

- **Status.** `draft` (the default when a post has none) or `published`; only
  published posts appear on the site. `scheduled` is accepted but does
  nothing yet: the post stays off the site like a draft. The Studio offers
  Draft and Published, plus Scheduled only for a file that already says it.
  Scheduling is on the roadmap.
- **Publish date (`publish_at`).** Overrides the date the site shows for a
  post, for example the date it first appeared elsewhere. The site orders
  posts by that same date, so it also moves the post in the home list and the
  feed, and its link preview reports it. Publishing keeps the real moment the
  post first went live in `first_published_at`, and
  `published_at` holds the date shown: `publish_at` when set, otherwise that
  moment. Clear the field and publish to show the real date again. It doesn't
  schedule: a published post with a future date is live now and shows the
  future date. In a feed reader, a post whose date changes keeps its address
  as its id, so it isn't sent again.

#### Renaming and removing

Posts, pages and series follow the same rules (`cli/src/sync/identity.ts`).

- **Finding an item's row.** Publishing looks up each post, page or series by
  its file path, then by its slug, then by any slug in its `previous_slugs`.
  An item whose slug changed, whose file moved, or both, updates its existing
  row and keeps its id (comments will stay attached once they exist). A slug
  that belongs to a different item of the same kind is a validation error.
- **Redirects.** Every slug in `previous_slugs` redirects (308) to the item's
  current address: `/p/<slug>`, `/<slug>` or `/series/<slug>`. So does the
  slug an item had until now when only the slug changed in the same file
  (posts only once published). The Studio adds the old slug to
  `previous_slugs` when you change a slug (posts: published or scheduled
  ones). Redirects live in one `redirect` table keyed by the old path.
  They're only added: one goes away when an item takes that address again or
  when its item is deleted, not when you delete the entry from the list.
- **Removal.** A row that no file matches is deleted from the site on the next
  publish, with its redirects (and a post's diagram links; the diagrams stay).
  Series go last, after posts have synced; a series whose file is gone but
  that posts still use stops publishing and names the posts. If the content
  folder has no posts, pages or series at all but the site has some,
  publishing stops instead (it's probably the wrong `--content-dir`).
- **Dry runs and series.** A dry run writes nothing, so a series that is new
  or renamed in this publish isn't in the database yet. Posts naming it are
  still accepted, because its file is in the content folder.
- **Renaming by hand.** Changing the slug and moving the file outside the
  Studio, without adding the old slug to `previous_slugs`, can't be linked:
  it publishes as a new item plus a removal, with no redirect.

#### Links to a previous site

A publication moving off Substack (or Ghost, WordPress or another platform)
can set `previous_site_url` in `site.yml` (Site tab, General: "Previous site
address"), for example `https://you.substack.com`: an http(s) address with no
path. Any address this site doesn't have then goes to the same address on the
previous site with a temporary redirect (307) (`web/lib/fallback.ts`):
`/p/old-post`, Substack's `/archive` and `/s/<section>`, Ghost's `/old-post`,
WordPress's `/2024/05/old-post`, and so on. `/subscribe` goes to
`subscribe_url` when one is set.

The site's own posts, pages, series and redirects always come first, so a post
you bring over later takes its address back without any change (which is why
the redirect is temporary). Without `previous_site_url`, unknown addresses are
a 404. With it, a mistyped address on this site shows the previous site's 404
instead; remove the setting once old links stop mattering. The catch-all
`web/app/[...path]` route serves pages (`/<slug>`) and sends everything else
on. This only helps while the publication keeps its domain and points it at
Semipress, with the old platform moved to its own address (for Substack, back
to `you.substack.com`). When a post's old and new addresses differ
(Ghost's `/old-post` brought over as `/p/old-post`), the old one still goes to
the previous site; pointing it at the new post needs the planned `redirects`
list.

#### Error pages

- **Not found** (`web/app/not-found.tsx`): "Page not found" and a link home,
  inside the usual navbar and footer. With `previous_site_url` set, unknown
  addresses go to the previous site instead (see *Links to a previous site*).
- **A page fails** (`web/app/error.tsx`), for example when the database is
  unreachable: "Something went wrong", with Try again and a link home,
  inside the navbar and footer.
- **The layout fails.** The root layout loads the site settings on every
  page; if that fails it logs the error and uses the neutral defaults (no
  logo, theme or nav links), so the page error above still shows.
  `web/app/global-error.tsx` is the last resort, with no navbar or theme.

All three use neutral copy, never a publication's name. A post page Next.js
has already cached keeps serving that copy during an outage; a post address
never rendered before gets Next.js's plain "500 Internal Server Error"
instead of the page above. In development, Next.js shows its error overlay;
the error pages appear in a production build (checked on 2026-12-08 with the
database unreachable). `robots.txt` still works without the database;
`sitemap.xml` returns an error until it's back. A build (deploy) fails while
the database is unreachable, which leaves the previous deploy live.

#### Link previews and the feed

Every page tells link previews (LinkedIn, X, Slack, iMessage; Open Graph and
X card tags) and search engines what to show, from `web/lib/social.ts`:

- **Home page:** the site title, the search description (`description`) and
  the link preview image (`images.social`: PNG or JPG, ideally 1200 × 630,
  uploaded with the other site images).
- **Posts:** the post's title (in search results too: a post page's
  `<title>` is the post title alone, without the " | <site title>" other
  pages get, since Google shows the site name separately and cuts titles off
  at about 60 characters), its description (else subtitle, else summary), its first diagram as the image (else the site's), and its
  publish date; previews show the site title as the site name.
- **Pages and series:** their own title and description, with the site's
  image.
- **Last updated:** a post's preview tags also carry its last-modified time,
  `updated_at`, which every publish that changed the post sets (any edit to
  its file or its diagrams). The sitemap gives the same date.
- **Structured data:** each post page includes a schema.org `BlogPosting`
  block (JSON-LD) with its headline, description, image, author, publisher
  (the site title), and `datePublished` (the date shown) and `dateModified`
  (`updated_at`). Google uses these for the date in search results. Readers
  don't see the updated date yet; see roadmap.md.
- **Canonical address:** every page names its own address on `site_url`, so
  a copy on a `*.vercel.app` address or with tracking parameters counts as the
  same page. Without `site_url`, Next.js uses the deploy's own address.

In the Studio, the description and image are under Site → Search and
sharing; the site title is under General. In the post editor, Search description sits
right after Title and Subtitle, and both Title and Search description show a
live character count against what search results show (60 and 160), warning
when it's over. There is no separate search title: add one only if a post's
headline doesn't work in search (see roadmap.md).

`/feed` (`web/app/feed/route.ts`, built by `web/lib/feed.ts`) is an RSS 2.0
feed of the 20 newest published posts with their full text (links and images
made absolute), the post's description, publish date and the site-wide
author. Every page links to it, so feed readers find it from the site's
address. It's cached for five minutes like the pages.

#### Search engines

`/robots.txt` (`web/app/robots.ts`) allows every crawler except the ones that
collect AI training data (`GPTBot`, `ClaudeBot`, `Google-Extended`, `CCBot`;
the list is `TRAINING_CRAWLERS` in `web/lib/seo.ts`), and points to the
sitemap. `Google-Extended` only controls AI training, so Google Search still
indexes the site.

`/sitemap.xml` (`web/app/sitemap.ts`) lists the home page, every published
post, every series and every page, each with when it last changed (the home
page takes the newest of those). Both use `site_url` from `site.yml` for
their absolute addresses; without it, they use the address the request came
in on, which is right locally and on a preview deploy but means search
engines could see a preview address, so set `site_url` before launch. Submit
`<site_url>/sitemap.xml` in Google Search Console and Bing Webmaster Tools
once the domain points at the site.

#### AI tools and agents

`/llms.txt` (`web/app/llms.txt/route.ts`, built by `buildLlmsTxt` in
`web/lib/markdown-export.ts`) follows the llmstxt.org proposal: the site
title, its description from `site.yml`, the author, then a one-line entry for
every published post (linking to its `.md` version), series and page.

`/p/<slug>.md` is the post as plain Markdown. `next.config.ts` rewrites it to
`web/app/md/p/[slug]/route.ts`, because `/p/[slug]` owns that path. It starts
with YAML details (title, description, address, publish date, author, level,
series and part), then the title, subtitle, summary and **Questions it
answers**, the body, and the **FAQ** at the end. The web page and the
newsletter copy never show Questions it answers or FAQ; this file is where
they're used. In the body, `::diagram` lines become images with their public
PNG and an italic caption (left out if the diagram has no PNG),
`:::prompt` blocks become blockquotes led by their title, and site-relative
links become absolute. The response carries `X-Robots-Tag: noindex` and a
canonical `Link` header so search engines list the web page instead, and the
web page links to it with `<link rel="alternate" type="text/markdown">`. An old
slug redirects to the current `.md`; an unknown one is a 404 (no fallback to
the previous site, which has no `.md` versions).

`robots.txt` still blocks the training crawlers. Tools fetching a page because
a person asked (ChatGPT, Claude or Perplexity answering a question) aren't
training crawlers, so they can read both. No major AI company has said its
crawler reads `llms.txt`; today it mostly helps agents pointed at the site.

### `semi migrate`

`semi migrate` brings the database to the schema this version of Semipress
expects. It applies, in order, every migration the database hasn't run yet:
Semipress's own (`supabase/migrations/`), then each installed extension's. It
uses `SUPABASE_DB_URL` like `semi publish` and needs no content folder.

- `semi migrate` applies what is pending. Each migration runs in its own
  transaction, so a failing one is rolled back and the run stops there, naming
  the file and the database's message; the ones before it stay applied. There
  are no down migrations: a fix is a new migration.
- `semi migrate --dry-run` lists what would be applied and writes nothing.
- It remembers what it applied in a `semipress_migration` table (row-level
  security on, no policies, so the public key can't read it), with a checksum
  per file. It warns, without stopping, when an applied file was changed, when
  an applied file is missing, or when a new file is numbered lower than one
  already applied. Two runs at once are safe.
- **A database set up by hand** (from the old migration files, before this
  command existed) isn't tracked yet. `semi migrate` stops and says so;
  run `semi migrate --baseline` once. It records Semipress's own migrations as
  applied without running them (`--through 0003` marks only those up to 0003;
  `--dry-run` shows the list first). It refuses a database with no Semipress
  tables and one that is already tracked. If you also applied an installed
  extension's migrations by hand, mark them afterwards with
  `semi migrate --baseline --extension <id>` (once Semipress's own are
  tracked), and say `--extension` again for each extension. Writing
  `create ... if not exists` in an extension's migrations avoids the problem.
- **Contract migrations.** A migration whose first line is
  `-- semipress: contract` removes something the deployed site may still read.
  On a database already in use, `semi migrate` stops before it and lists it as
  waiting; once the site that no longer needs it is deployed, run
  `semi migrate --contract`. A brand-new database holds nothing back.
- **`semi publish` checks too.** Against a tracked database that is behind it
  stops (exit code 4) with the migrations named and "Run `npm run semi --
  migrate`, then publish again" (the Studio's Update site shows the same). A
  database with no Semipress tables says so. A database that isn't tracked
  yet publishes as before, with a warning to baseline it.
- A migration file that has its own `begin`/`commit`/`rollback`, or that uses
  `create index concurrently`, is refused: each file already runs in its own
  transaction. A first run that fails partway counts as a database in use.
- `--json` prints `{ ok, command: "migrate", mode, dryRun, tracked, applied,
  pending, heldBack, warnings }`. Exit codes: 0 success, 2 usage, 4 config
  (missing `SUPABASE_DB_URL`, a badly named file, an untracked database), 5 a
  database error, including a migration whose SQL failed.

### `semi import`

`semi import <url> --content-dir <path>` turns a public post into
`posts/<slug>/post.md`. It is for a writer's own writing: it shows a writer who
isn't comfortable with Markdown that they don't have to write in the Studio, and
it is the first step of moving from another platform.

- **Any public link works.** The page is fetched like a visitor would (a real
  headless browser is used when the page only shows its text once JavaScript has
  run). A reader-view style extraction finds the article; the title, date,
  description and cover come from the page's own metadata (JSON-LD, Open Graph).
- **Platform adapters** improve on that where a platform's pages are known.
  Substack is first (`cli/src/import/adapters/substack.ts`): the subtitle, the
  slug from `/p/<slug>`, the original image files rather than resized copies, and
  captions kept as an italic line under the image. Adding another platform is one
  file implementing the `Adapter` type.
- **Formatting is converted, words never are.** Headings, bold, italics, links,
  lists, quotes, code and tables become Markdown. A heading's own bold is
  dropped and spaces inside bold or italics move outside it.
- **What doesn't come across is listed:** buttons, subscribe forms and embedded
  players. The command prints each one so the writer knows.
- **Images** (PNG, JPG, GIF, WebP, AVIF, up to 10 MB) are downloaded into
  `posts/<slug>/images/` and the Markdown points at them, so publishing uploads
  them (see *Post images*). An image that can't be downloaded or is another type
  keeps its original address and is reported.
- **The date** goes in `publish_at`, so the site shows the original date. The
  post is published unless `--draft`.
- **It refuses** a paid-only post, a page with no article in it, a page that
  blocks automated reading, and a post whose folder already exists (use
  `--slug`). In each case nothing is written.
- Run `semi publish --dry-run` afterwards and read the post once.

### `semi doctor`

`semi doctor` answers "is my setup working, and if not, what do I do?". It only
reads: it never changes anything, and it never prints a secret (variables show
by name, the database by its host). Each check shows `✓` (fine), `!` (a
warning), `✗` (a failure) or `-` (skipped), and every `!` and `✗` comes with
the thing to do.

| Check | Fails or warns when |
| --- | --- |
| Node.js | Older than 22.9 (fails) |
| Git | Not installed (warns: the Studio needs it to commit and push) |
| Chromium | Playwright's Chromium isn't installed (warns: diagrams are rendered with it; `npx playwright install chromium`) |
| Claude Code | No `claude` command (warns: the Studio's Suggest metadata and Make diagram use it) |
| Credentials | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_DB_URL` is missing, still the example value, or the wrong shape (fails) |
| Site credentials | `web/.env.local` or its two `NEXT_PUBLIC_SUPABASE_` variables are missing (warns: only needed to run the site on this computer; on a host they are host settings) |
| Database | It can't connect (fails), explained: wrong password, host not found (with the IPv6 hint for `db.….supabase.co` and the "Session pooler" fix), unreachable (is the project paused?), wrong database name |
| Supabase API | `SUPABASE_URL` is unreachable or the service role key is rejected (fails) |
| Migrations | No Semipress tables (fails: `semi migrate`), set up by hand and not tracked (warns: `semi migrate --baseline`), behind (fails: `semi migrate`), contract migrations waiting (warns: `semi migrate --contract` once the new site is deployed), changed or missing files (warns) |
| Extensions | The generated files don't match `extensions.json` (fails: `semi extension regenerate`) |
| Content folder | Only with `--content-dir`: not a folder, no or invalid `site.yml`, an extension entry that isn't installed (fails) |

`npm run semi` needs Node.js 22.9 or newer to start at all, so on an older Node
it stops with `bad option: --env-file-if-exists` before doctor can run; the
Node.js check is for the case where it can run. Every warning and failure comes
with what to do, including a check that couldn't run.

If the credentials fail, the database, API and migrations checks are skipped
instead of piling on follow-on errors. Exit code 0 means nothing failed
(warnings are optional things); 4 means at least one check failed. With
`--json` it prints `{ ok, command: "doctor", checks: [{ id, title, status,
detail, fix? }], summary: { ok, warn, fail, skip } }`, where `ok` is true when
nothing failed.

## The Studio

A local app for writing and publishing without editing Markdown, frontmatter
or YAML by hand: posts, pages, series and the site's settings and theme. Start
it from the repo root:

```bash
npm run semi -- studio --content-dir ~/my-publication
```

It opens your browser at a link with a fresh token for this run. The Studio runs only
on your machine (`127.0.0.1`), and only that link can use it. Add
`--port <number>` to use a port other than 4000, or `--no-open` to print the
link without opening the browser. Stop it with Ctrl+C.

- **Posts:** every post, drafts first, then published, with its series part
  and when it was edited. **New post** creates
  `posts/<slug>/post.md` as a draft. **⌘S** (Ctrl+S) saves whatever editor is
  open, like its Save button. The header's **Push** button shows how many
  commits aren't pushed; its tooltip says how many files aren't committed.
  **Delete** (the trash icon in the editor) removes a
  draft's folder and commits the deletion to your content repo, so you can
  restore it from Git history (a draft never committed is gone for good).
  A published post can be deleted too: it stays on the site until the next
  publish, whose preview lists it under **Will be removed from the site**.
- **Changing a post's slug:** saving a new slug renames `posts/<old>/` to
  `posts/<new>/`, commits the rename and opens the post at its new address;
  a banner says so before you save. If that folder already exists, Save
  refuses and writes nothing. For a published or scheduled post the old slug
  goes into `previous_slugs`, so once published the old address redirects. A
  folder already out of step with its saved slug gets a **Rename folder**
  button. The publish preview shows renames as "Renamed from …; … will
  redirect".
- **Pages:** saving a new slug renames `pages/<old>.md` to `pages/<new>.md`,
  adds the old slug to `previous_slugs` and commits ("Rename page: old →
  new"); a banner says so first. **Delete** commits the deletion; the page
  stays on the site until the next Update site. Nav and footer links in
  `site.yml` aren't rewritten: the old address redirects.
- **Series:** the slug is editable on the Series tab. Saving a new one renames
  `series/<old>.yml`, adds `previous_slugs`, and rewrites `series:` in every
  post of that series, in one commit ("Rename series: old → new"); the banner
  lists the posts first. **Delete series** works only when no post uses it.
- **New series from a post:** the post's Series field has **New series…**,
  which creates `series/<slug>.yml` and selects it.
- **Editor:** **Details** is a form for the frontmatter, built from
  `semi schema`; **Write** is the Markdown body; the preview uses the site's
  styles and shows diagrams as they'll be published. Drag the divider between
  the editor and the preview to resize them (double-click it to reset); the
  Studio remembers the width. The top bar shows a live word count of the
  body (link text counts, URLs, images, directives and HTML tags don't). **Save** rewrites
  only the frontmatter lines of the fields you changed (a changed field keeps
  its trailing comment, quotes and `[a, b]` list style), so every other line
  stays exactly as you wrote it and Git diffs show just your edit. The body is
  written exactly as typed. If the file changes elsewhere (another editor, Claude
  Code), the Studio warns you and won't overwrite it without asking.
- **Copy for newsletter** (the outlined button beside Delete and Save in the
  post editor): copies an email version of the saved
  post to paste into a new post in your newsletter's editor (for example
  Substack's). **Full post** (default) is the whole body, ending with "Read
  this on <site title>"; the title and subtitle have their own Copy buttons,
  for the editor's separate boxes. **Teaser** is a short blurb for mentioning
  the post inside another issue: the Summary, a diagram you pick (the first by
  default) and a "Read the full post →" link, with no title or subtitle. The body is plain
  semantic HTML: prompts become quotes with a bold title, diagrams become their
  published PNG in a `<figure>`, centred, with the caption centred and in italics below it (as in the editor),
  tables become bulleted lists (Substack's editor has no tables: one item per
  row, the first cell in bold, later cells labelled with their header when
  there are three or more columns; the dialog says so), links to your own pages become
  full addresses, and site-only blocks and raw HTML are left out. The dialog
  warns when the post isn't published, a diagram's image isn't online yet,
  there are unsaved edits, or there's no Summary; it needs **Site address**
  (`site_url`) set on the Site tab before it can copy. A spinner shows while
  it prepares the email; most of that time is checking each diagram's image
  is online, and images found online are remembered for five minutes.
  The email follows the editor's styling: any change to how the editor or
  site styles content (captions, quotes, prompts, code, images) needs the
  matching change in `renderEmailHtml`.
- **Suggest metadata:** drafts the search description, summary, questions it
  answers, FAQ and topics with Claude Code on your machine, using your own
  Claude plan. Needs Claude Code installed and signed in. Each click is a
  separate run and uses some of your plan. Suggestions only fill the form;
  nothing is written until you Save.
- **For AI tools:** Questions it answers and FAQ sit in a collapsed section
  of Details, because readers never see them; they go only in the post's
  `/p/<slug>.md`. Changing Status to Published (from anything else) fills
  whichever of the two is empty, with one Suggest metadata run that asks for
  just those fields (`fields` in `POST /api/suggest`; `lib/publish-fill.ts`
  decides which). It never overwrites what you wrote, opens the section with
  a note saying what happened, and writes nothing until you Save. Without
  Claude Code the note says so and the fields stay empty. A post whose file
  already says `status: published` isn't filled; run Suggest metadata.
- **Update site** (runs `semi publish`): sends every saved change in the
  content folder (posts, pages, series, site settings), not just the item
  open in the editor. It shows what will change (a dry run), sends it after
  you confirm, then commits those files in your content folder. Drafts are
  sent but stay hidden; a post's Status decides whether it's on the site.
  Nothing is deployed: the site's code isn't rebuilt, it just reads the
  database. It was called Publish until 2026-12-09; it was renamed because,
  in a post's editor, Publish read as "publish this post". Other files
  you've changed or staged stay out of the commit (its message still starts
  `Publish:`). **Push** sends those commits to your remote; the Studio never
  pulls or force-pushes. Pushing doesn't change the site: Update site does,
  and Push is a backup. Update site first, then Push. The dialog and the Push
  button's tooltip say this in the Studio. Updating uses the same
  credentials as `semi publish` (`cli/.env`).
- **Pages:** every page in `pages/` with its address. **New page** creates
  `pages/<slug>.md` (refusing reserved slugs and ones another page uses) and
  can add a link to it in the nav or the footer (Footer by default). A page
  opens in the same editor as a post, without Delete, Suggest metadata or a
  subtitle. The file name stays fixed if you change the slug.
- **Series:** every series with how many posts use it. **New series** creates
  `series/<slug>.yml`. A series has a title and a blurb; its slug can't change
  in the Studio, because posts point at it.
- **Site:** every `site.yml` setting in sections (General, Homepage,
  Navigation, Footer, Newsletter, Images, Theme), with one **Save**, and a live
  preview beside the form: a small mock of the navbar, the top of the homepage,
  a byline and the footer, in your theme, that outlines where the field you're
  editing appears (fields that never appear on a page say where they're used).
  Nav and footer links are rows you can reorder; images are picked from the
  files in `assets/`. The Theme section has four colour pickers, a heading and
  a body font picked from font files in `assets/`, and a live sample of your
  unsaved choices; it warns when text on the background is hard to read
  (contrast below 4.5:1) and when no bold file is chosen (see *Theme* below).
  The post preview uses the saved theme.
- **Saving pages, series and `site.yml`** rewrites only the changed fields'
  lines. A changed nested field (say the hero headline) rewrites its small
  block, and the values in it you didn't touch keep their quoting. Before
  writing, the Studio runs the same checks `semi publish` does and refuses a
  file that publishing would reject. Saving never changes the live site;
  Publish does (see *Making a theme change live* below for the steps).

Designs: `docs/specs/2026-12-05-studio-slice-1-design.md` (with its plan,
`docs/specs/2026-12-05-studio-slice-1-plan.md`),
`docs/specs/2026-12-06-theme-design.md` and
`docs/specs/2026-12-07-studio-slice-2-design.md` and
`docs/specs/2026-12-07-copy-for-newsletter-design.md`.

Tests: `npm test --workspace studio` (unit) and
`npm run test:e2e --workspace studio` (Playwright, with a fake publisher and a
fake `claude`, never a real database; run it through the workspace script,
since paths in its config are relative to `studio/`). It uses port 4100 and a
fixed scratch content folder, which each run wipes. Two runs at once (two
checkouts or Claude sessions) break each other: give the second run its own
port and folder, and its own checkout so Next.js's `.next` cache isn't
shared, for example `STUDIO_E2E_PORT=4217 STUDIO_E2E_DIR=/tmp/e2e-2 npm run
test:e2e --workspace studio` in a `git worktree`.

Two things about running on Next's dev server, which `semi studio` uses:

- Next keeps only the 5 most recently used routes compiled by default and
  disposes of the rest, and a request that arrives while a route recompiles
  gets a bare 404. `studio/next.config.ts` keeps every route compiled for the
  session (`onDemandEntries`).
- Each page compiles on its first visit, which can take several seconds, so
  the e2e checks wait up to 15 s (`expect.timeout` in
  `studio/playwright.config.ts`).

Editors ignore a repeat load of the same unchanged file (React runs mount
effects twice in development), so a second load can't wipe what you've typed.

## Extensions

An extension is an npm package that adds to Semipress without editing its
core: a content folder that `semi publish` syncs into its own tables, Markdown
directives, API routes and pages on the site, and a panel in the Studio. Comments, testimonials and sponsorships are meant to ship this way. The example in `packages/example-extension` (id `hello`) is the one used below.

**The extension API is experimental.** It is version 1 (`"api": 1` in an
extension's `package.json`) and will change, notably to let an extension add a
whole kind of content, such as books (see `docs/content-types-brainstorm.md`).
A change that breaks existing extensions ships as a new API version, and
`semi extension add` refuses an extension built for a version it doesn't
support. Expect to update your extensions when that happens.

**Extensions are fully trusted.** An installed extension runs on your machine
during `semi publish`, on your web host, and inside the Studio, with your
database and secrets in reach. Install only ones you trust.

### Installing

```bash
npm run semi -- extension add semipress-ext-hello --content-dir ~/my-publication
```

The package can be anything `npm install` accepts: a name, a Git URL or a
local path (`./packages/example-extension`). The command records it in
`extensions.json` at the repo root, regenerates the registries
(`cli/src/extensions.generated.ts`, `web/extensions.generated.ts`,
`web/extensions.client.generated.ts`, `studio/extensions.generated.ts`), adds
an entry to `site.yml`, and prints what is left to do:

1. Run `npm run semi -- migrate`: it applies the extension's migrations, after
   Semipress's own.
2. Set its secrets on your web host, and in `web/.env.local` to run the site
   locally. Secret names start with the extension id in capitals (`HELLO_API_KEY`).
3. Commit the repo (`extensions.json`, `package.json` and the generated
   files) and redeploy. On Vercel, keep "Include files outside the root
   directory" on so the build sees `extensions.json`.

`semi extension list` shows what is installed; `semi extension list --check`
exits non-zero if `extensions.json`, `package.json` and the generated files
disagree, so run it in CI and after touching any of them. Never hand-edit
`*.generated.ts`; `semi extension regenerate` rewrites them.

### Turning it on in `site.yml`

```yaml
extensions:
  hello:
    folder: hello/      # optional; default <id>/
    settings:
      greeting: Hi
```

An installed extension does nothing until `site.yml` has an entry for it
(`add` writes one with its example settings commented out). Each extension
checks its own `settings` and an error names the field. **Settings are public:** they are synced to the
database and the site can read them, so never put a secret there. The folder
must be inside the content folder, and can't be `posts`, `pages`, `series`,
`diagrams`, `assets` or `drafts` (in any letter case), nor overlap another extension's folder. An
entry for an extension that isn't installed stops `semi publish` and tells you
to run `semi extension add`.

### What `semi publish` does with extensions

After series and `site.yml`, and before posts and pages, publish saves each
enabled extension's settings (table `extension_setting`) and runs its `sync`
over its folder. Each item shows in the report as `extension: hello/first (would sync)` and in `--json`. A sync runs in its own database transaction,
which is rolled back on an error and in `--dry-run`. Warnings (a skipped file, a directive used wrongly, a directive from an extension with no `site.yml` entry) never stop the publish; a bad `settings` value or a sync that throws does. Publish touches `extension_setting` only when an extension is installed or enabled, so
publishing works before the `extension_setting` table exists.

### Removing

```bash
npm run semi -- extension remove hello --content-dir ~/my-publication
```

This checks `site.yml` can be edited (a broken one stops the command before
anything changes), takes the extension out of `extensions.json`, regenerates
the registries, uninstalls the package, then deletes the `site.yml` entry (Git
keeps the old settings). If that last edit fails, the extension is still
removed and the command says to take `extensions.<id>` out of `site.yml`
yourself. It leaves the content folder and the extension's tables alone, and
prints where they are. Both `add` and `remove` edit `site.yml` as text, so your
comments and spacing stay as they were.

## Writing an extension

An extension is a package with a `semipress` field and up to five exports:

```json
{
  "name": "semipress-ext-hello",
  "semipress": { "id": "hello", "api": 1 },
  "exports": {
    ".": "./src/index.ts",
    "./cli": "./src/cli.ts",
    "./web": "./src/web.tsx",
    "./web-client": "./src/web-client.tsx",
    "./studio": "./src/studio.ts"
  },
  "dependencies": { "@semipress/extension-api": "*" }
}
```

Only `.` is required. `api` is the extension API version (this Semipress
supports `1`). `@semipress/extension-api` holds the types, the `define*`
helpers and a few functions; until it is published to npm, depend on it by
Git URL or local path.

**Names.** An id is lowercase words joined by single hyphens (`my-ext`).
Secrets start with the id in capitals and underscores (`HELLO_`, `MY_EXT_`);
tables start with `ext_<id>_` with hyphens as underscores (`ext_hello_note`;
a convention, which the docs and example follow but the core doesn't enforce).
Directive names are global, so they can't repeat across extensions or take a core
one (`prompt`, `diagram`, `subscribe`, `series-list`, `video`). The top-level URL
`/ext` is reserved for extensions.

### `.`: metadata and settings

```ts
export default defineExtension<{ greeting: string }>({
  name: "Hello",
  secrets: [{ name: "HELLO_API_KEY", required: true, description: "Any value." }],
  exampleSettings: "greeting: Hi",
  parseSettings(raw) { /* return the settings, or throw settingsError("greeting", "expected a string") */ },
});
```

`parseSettings` gets the `site.yml` value (`undefined` when omitted, so it can
supply defaults).

### `./cli`: sync and directives

`sync(ctx)` gets `folder`, `files`, the validated `settings`, `sql` (a postgres.js
transaction), `dryRun` and `warn(message, file?)`, and returns items
(`{ slug, action, sources }`, with `action` one of `unchanged`, `synced`,
`would-sync`, `removed`, `would-remove`). The `hello` extension turns each
`<slug>.md` into a row of `ext_hello_note`, skips rows whose content hash hasn't changed, honours `dryRun`, and deletes rows whose file is gone.

`directives` adds Markdown directives. Each has a `kind` (`leaf` or
`container`), `html(node, ctx)` for the site (run at publish time),
`email(node, ctx)` for the newsletter copy and an optional `check(node, ctx)`
that returns a warning. `email` returns Markdown (or `null` to leave the directive out), because the newsletter keeps only plain
semantic HTML. That Markdown may hold directives too; after five nested levels
they are left out. If `html`, `email` or `check` throws, publish stops with an
error naming the extension, the directive and the file.

The `node` (`DirectiveNode`) has `name`, `kind` (`leaf` or `container`),
`attributes` (strings) and `children` (the container's Markdown syntax tree,
empty for a leaf). The `ctx` (`DirectiveContext`) has the validated
`settings`, `siteUrl` (`site_url` from `site.yml`, or `null`) and
`renderChildren()`, which returns a container's children as HTML.

The CLI part is compiled into the Studio's server code too (the Studio
publishes with it). A native or heavy dependency may need adding to
`serverExternalPackages` in `studio/next.config.ts`, as Semipress does for
`sharp` and `playwright`.

A post's saved version includes a fingerprint of the settings of the extensions whose directives it uses, so changing those settings re-renders it on the next publish.

### Directive widgets

Publish-time HTML is the same for every reader. For anything interactive,
return `widgetHtml(id, name, props, fallbackHtml)` from `html`. It writes a
marker element with the props and the fallback inside, shown without
JavaScript and until the widget mounts. The `./web-client` export maps the
name to a React component, and the site mounts it over the marker in posts and
pages:

```tsx
"use client";
function Greet({ props }: WidgetComponentProps) { /* a button that counts waves */ }
export default defineWebClientExtension({ widgets: { greet: Greet } });
```

### `./web`: API routes and pages

```ts
export default defineWebExtension({
  api: { greeting: { GET: (_request, ctx) => Response.json({ greeting: ctx.settings.greeting }) } },
  pages: { notes: { metadata: () => ({ title: "Notes" }), render: async (ctx) => /* JSX */ } },
});
```

`api.greeting` answers `/api/ext/hello/greeting/...`; `pages.notes` renders at
`/ext/hello/notes/...` inside the site layout. The context has `settings`, the
path segments after the key (`params`), `searchParams`, the site's title and
address, a read-only Supabase client, and `sendMail` with `mailConfigured` (see *Sending email*). Extension pages are always dynamic (not cached). Next's `notFound()` and `redirect()` work inside a page's `render`. A missing secret answers `503`, an unknown or disabled extension `404`, and an error `500` with no details. Extension routes only exist for extensions that have a
`site.yml` entry.

### Sending email

`ctx.sendMail({ to, subject, html, text?, replyTo?, reason? })` is on the
context of web API routes and pages. It sends one email in the publication's
layout (see *Email*) and returns `{ id }`. `html` is the body only; `text` is
derived from it when absent; `reason` becomes the footer line ("You joined the
waitlist on example.com."); `replyTo` overrides `site.yml`'s `reply_to` for
this message. `to` is exactly one address: one recipient per call, by design,
which keeps this transactional. Check `ctx.mailConfigured` before promising an
email: it is false when `email.from` is missing, or in production when
`RESEND_API_KEY` is missing. In development without a key it is true and
emails are printed instead of sent (see *Email*).

Escape anything a reader typed before putting it in `html`, with `escapeHtml`
from `@semipress/extension-api`. The body is otherwise trusted and passes
through as written.

`sendMail` throws a `MailError`. Catch it with `isMailError(err)` and read
`err.code`: `not-configured` (a missing piece, named in the message),
`invalid` (`to` isn't exactly one address, `replyTo` isn't one address, the
subject is empty or has a line break, or the body is empty), `rejected`
(Resend refused it; for example an unverified domain or a bad key; `err.status`
has Resend's status) or `failed` (the request didn't finish, or took more than
10 seconds). Decide what the reader sees, and log what you want to keep: an
error you catch isn't logged for you, and an uncaught one is logged on the
server with the extension id and answers a generic `500`. There are no
retries (retry yourself if you want one), and no limit on how often a route
can send, so rate-limit your own forms.

### `./studio`: the panel

```ts
export default defineStudioExtension({ panel: { label: "Notes", entry: "panel/index.html" } });
```

The panel is a page in your package. The Studio adds a nav item with the label and
loads the page in a sandboxed frame (`allow-scripts` only, no
`allow-same-origin`), so it can't read the Studio's cookies or call its API.
Files are served from `/ext-assets/<id>/` and can be read without the Studio cookie, because the sandboxed frame sends none. They carry a
`Content-Security-Policy: sandbox allow-scripts` header (plus `allow-downloads`
or `allow-popups` when the panel's `allow` lists them), so opening a panel file
directly in a tab runs it in the same sandbox, never as the Studio. The
panel talks to the Studio with `postMessage`: send `{ id, op, args }` and get back `{ id, ok, result }` or `{ id, ok: false, error }`. The operations:

- `list({ dir? })`: files and folders in the extension's content folder.
- `read({ path, encoding? })`: `utf8` (default) or `base64`.
- `write({ path, content, encoding? })`: creates folders; up to 10 MB.
- `remove({ path })`.
- `context()`: the extension's settings and the site's theme.

Paths are relative to the extension's folder. Absolute paths, any `..`, NUL bytes and anything that
resolves (through symlinks) outside the folder are refused, and so is a
symlink that points nowhere. Writes are plain file changes, so they show in the Studio's
Git status like any edit. `panel/panel.js` in the example is a complete client.

### Migrations and testing

Put SQL in the package's `migrations/` folder and name the files
`NNNN_description.sql` (`0001_note.sql`: four digits, then lowercase letters,
digits and underscores). `semi migrate` applies them after Semipress's own, in
the order of `extensions.json`, and records them under the extension's id.
Each file runs in its own transaction, so don't use `create index
concurrently` or your own `begin`/`commit`. Never edit a file once it has been
applied anywhere; add a new one. A change that removes something your
extension's deployed code still reads is a contract migration (first line
`-- semipress: contract`), held back until `semi migrate --contract`. Tables
the site reads need row-level security and a public read policy.

Test the pure parts with `node:test`: call `parseSettings`, a directive's `html`, `email` and
`check` with a hand-made node and context, and check the output. See
`packages/example-extension/test/hello.test.ts`. Run `semi publish --dry-run` against a throwaway database for the sync.

## Email

The site can send one email at a time for the extensions you install, for
example a confirmation when someone joins a waitlist. Newsletters still go out
from your provider, such as Substack; the site never sends to a list. With no
installed extension that sends mail, the site sends nothing, whatever you set
up here.

### Setting it up

1. Create a [Resend](https://resend.com) account.
2. Add your domain in Resend and verify it. Resend shows the DNS records to
   add at your domain host.
3. Create an API key with sending access, limited to that domain.
4. Set `RESEND_API_KEY` in your web host's environment variables and redeploy.
   It lives only there (and in `web/.env.local` for local work), never in
   `site.yml`, the database or Git.
5. Set `email.from` in `site.yml`, and optionally `email.reply_to`, or fill in
   Studio → Site → Email:

   ```yaml
   email:
     from: "Your Publication <hello@example.com>"   # a name and address, or just an address
     reply_to: "you@example.com"                    # optional; replies go to `from` without it
   ```

   The address's domain must be one you verified in Resend. Semipress can't
   check that, so Resend's error says so on the first send. These two values
   are public (they're in `site_setting`, like the rest of the site's
   settings), so don't put anything private in them.
6. Run `semi publish`.

In production, mail counts as set up only when both `email.from` and
`RESEND_API_KEY` are present (`MAIL_TRANSPORT=log` isn't allowed there). In
development without a key, the log transport counts as set up
(`mailConfigured` is true and emails are printed), as long as `email.from` is
set. `MAIL_TRANSPORT=resend` without a key is not set up anywhere.
`semi publish` checks that both values are a well-formed address (at most one
`<...>`). It stores `email_from`, `email_reply_to` and `theme_values` in `site_setting`. The
site reads these columns only when an extension route or page runs (a separate
query, `getMailSettings` in `web/lib/mail-settings.ts`), never for ordinary
pages. If the database is behind and lacks those columns, that query fails, the site logs
`Email settings unavailable (run npm run semi -- migrate?)` and mail is simply
not set up.
`theme_values` is the theme's font names and colours with defaults filled in,
stored next to `theme_css` because that column holds only CSS.

### Working locally

Without `RESEND_API_KEY`, `npm run dev` doesn't send anything. It prints each
email (headers and plain text) to the terminal and saves the finished HTML to
a file in your system's temp folder, printing its path so you can open it in a
browser. A key alone sends for real. To force printing even with a key set,
use `MAIL_TRANSPORT=log` (development only). In production a missing key is
never a silent print: sending fails with `not-configured`, and
`MAIL_TRANSPORT=log` is treated as not set up.

### How the email looks

Every email uses one layout: your logo (or the site title as text when there's
no logo), linked to the site; the message in a white card; then a footer with
the reason line the extension gives (why the reader got this) and your site
address. Text and link colours, the background and the fonts come from your
theme. Custom font files aren't embedded, since most mail apps ignore them, so
the theme's font name is followed by a safe fallback (Georgia for a serif
heading font, otherwise the system sans-serif). The HTML is table-based with
inline styles and a 600 px maximum width, so Gmail, Outlook and Apple Mail
render it alike.

## Editing site-wide copy (site.yml) and publishing changes

`site.yml` lives in the content repo, not in this codebase
(`<content-folder>/site.yml`). It holds `site_title`,
the homepage hero `headline`, and optional `hero.subheadline` (the
publication description, under the headline), `nav` (links after Home; the
navbar itself always shows), `creator_bio` (Markdown, under the description;
`bio` is its old name), `footer` (`copyright`, `links`), `description`, `author`, `home_label`,
`subscribe_url`, `email` (`from` and `reply_to`, see *Email*), `site_url` (your site's public address, used for links in
newsletter copies and the sitemap), `previous_site_url` (see *Links to a
previous site*), `empty_state`, `images` (`logo`, `icon`, `favicon`, `social`,
`watermark`) and `theme` (fonts and colours) — run `semi schema` for every field, or see
`CLAUDE.md`'s Content folder section for the shape. Edit it in the
Studio's Site tab, or directly with any editor.

**Run `semi publish` from the branch/worktree that actually has the
`site.yml` sync wired up.** `walkContent`/`syncSite` in
`cli/src/index.ts` and `cli/src/walk-content.ts` handle it. If a
`semi publish` run shows no `site: ...` line at all even though
`site.yml` exists at `--content-dir`, you're likely running an older
checkout that predates this feature — check that
`grep -n "syncSite" cli/src/index.ts` comes back non-empty in whichever
`cli/` you're invoking.

### Site images

`images.*` paths in `site.yml` are relative to the content folder and must
stay inside it (by convention in `<content-folder>/assets/`).
`logo`, `icon` and `favicon` accept png, jpg, webp, svg or ico (favicon and
icon may be ico) and are uploaded by `semi publish` to the public
`site-assets` bucket under a content-hashed name (`logo-3fa9c1d2.png`), so a
changed image gets a new URL. Editing only an image re-syncs `site.yml`.
`watermark` (png, jpg, webp or svg) is never uploaded: the diagram renderer
reads it locally, and its bytes feed every diagram's hash, so swapping it
re-renders all diagrams on the next publish. With no watermark, diagrams get
none. `--dry-run` checks that every image exists and has a supported type.

### Theme

The optional `theme` section sets the site's fonts and colours:

```yaml
theme:
  fonts:
    heading:              # titles and headings
      name: Fraunces      # the CSS family name
      files: [assets/fonts/fraunces.woff2, assets/fonts/fraunces-italic.woff2]
    body:                 # post text and everything else
      name: Inter
      files: [assets/fonts/inter.woff2]
  colors:                 # hex
    text: "#1a1a1a"
    background: "#fdfcfa"
    accent: "#1a6f9e"     # links, quote borders, new diagrams
    muted: "#6b6b6b"      # captions, dates, secondary text
```

- Every key is optional; anything left out keeps the default (Source Serif 4,
  Inter and the colours shown).
- Font files are `.woff2`, `.woff`, `.ttf` or `.otf` inside the content folder.
  One variable font file covers every weight; static fonts need a file per
  weight and style. Semipress reads each file's weight and style itself. Fonts
  from Google Fonts work: download them into `assets/fonts/`. A paid font needs a
  licence that allows embedding on a website; that's your responsibility.
- `semi publish` (and `--dry-run`) fails with the field named when a colour
  isn't hex or a font file is missing, outside the folder, of another type or
  unreadable. It uploads font files to `site-assets` under hash-based names
  (`font-3fa9c1d2.woff2`) and stores the generated CSS in
  `site_setting.theme_css`. Changing a font file re-syncs `site.yml`.
- On the site, each theme font comes first in its stack, then the built-in
  font, then system fonts, so a font that fails to load falls back cleanly.
- The theme also sets new diagrams' text colour, accent and font (see the
  diagram *Style guide*). Existing diagrams keep the colours in their files.

#### Making a theme change live

1. **Save** (in the Studio's Site tab) or edit `site.yml` by hand. This only
   changes the file on your machine.
2. **Update site** (in the Studio), or `semi publish`. This uploads any new
   font files and stores the theme in the database. If the Studio has unsaved
   theme edits, Update site offers to save them first.
3. **Commit and push** the content repo (the Studio commits on Publish; Push
   sends it), so GitHub matches what's live.
4. **Wait up to 5 minutes.** The site refreshes each page from the database
   every 5 minutes, so the new fonts and colours appear on the next refresh.

The deployed site must be running a version of `web/` that includes the theme.
If your host deploys automatically
when `main` changes, it already does; otherwise deploy first.

### Publishing notes

The command and the environment setup are in *The `semi` CLI* above.

- `--dry-run` only **validates** (catches things like an unknown
  series reference) and reports what *would* change — it writes
  nothing to the database. A dry run can never be "seen" on
  localhost, since the dev server reads from Supabase, not from
  `site.yml` directly.
- The final summary counts every item type ("Done. N item(s) synced, M
  unchanged"), not just posts — a run that only syncs `site.yml` used to
  print "0 post(s) synced", which looked like nothing happened.
- Drop `--dry-run` to actually write the change to the live Supabase
  `site_setting` row. Refresh the local dev server afterward to see
  it — `getSiteSettings()` isn't deduped across requests in dev mode,
  so a normal page refresh picks up the new value immediately.

## Writing workflow: Google Doc to published post

How a post gets from a Google Doc onto the site until the Studio (Phase 4)
exists. The Markdown file is the only source of truth; the Doc is a drafting
and review surface. Nothing in Semipress talks to Google (no Drive/Docs API,
no OAuth): the import happens in a Claude Code session through the Google
Docs/Drive connector, which brings its own auth.

1. **Draft and review in the Doc.** Use Google Docs comments and
   suggestions until the text is settled. Don't paste images, and don't type
   directives or frontmatter into the Doc (Docs smart-quotes and escapes
   them). Where a diagram or prompt block belongs, leave a placeholder such
   as `[DIAGRAM: ERD of users and orders]` or `[PROMPT: Title]` followed by
   the prompt text.
2. **Import.** Give Claude the Doc link and the post folder. It fetches the
   Doc through the connector and writes `posts/<slug>/post.md` in the content
   repo (`<content-folder>`). Two kinds of cleanup happen
   during import:
   - *Mechanical fixes that apply to any site:* un-escape characters
     (`_`, `[`, `{`), fix smart quotes and dashes inside code and prompt
     blocks, and check that bold, italics, code and links survived. Claude
     flags any formatting the connector dropped.
   - *Editorial conventions, read from the writing style guide* (below), not
     hardcoded in the workflow.
3. **Fill in the Markdown.** Everything below happens in `post.md`:
   - **Frontmatter** (YAML at the top): title, subtitle, slug, description,
     summary, author, series, series_order, level, status, publish_at, and so
     on. See `CLAUDE.md` or run `semi schema` for the full list. Claude drafts
     a skeleton; the values only the author knows (slug, series,
     `series_order`, status, `publish_at`) are filled in by the author, or by
     Claude when told.
   - **Directives** in the body: `::diagram{src alt caption}`,
     `:::prompt{title}`, and the others in `CLAUDE.md`. Claude converts the
     Doc's placeholders into these.
4. **Diagrams.** Create each diagram as an HTML/SVG file in the shared
   `diagrams/<topic>/` folder (mermaid, Claude Design or Claude Code; see the
   style guide below). A `::diagram` `src` must be `diagrams/<topic>/<file>`
   relative to the content dir, and the file must exist before publishing.
   Diagram paths are permanent and never moved.
5. **Series.** If the post belongs to a series, `series/<slug>.yml` must
   exist. The sync runs series first, so a new series and its posts can go
   out in the same run.
6. **Validate.** Load the env (see *The `semi` CLI*), then run
   `semi publish --dry-run`. It validates frontmatter, slug rules, reserved
   slugs, diagram paths and series references, and reports what would change,
   without writing anything. Fix any `ValidationError` and re-run.
7. **Publish.** Run `semi publish` without `--dry-run`. Posts and the diagrams
   they reference are hash-gated, so only changed items sync and a re-run is
   safe. Diagrams are rendered to PNG, watermarked and uploaded to the
   `diagrams` bucket as part of the sync.
8. **Check the site.** `/p/<slug>` shows the post. Locally a refresh picks it
   up immediately; in production, ISR revalidates every 5 minutes (on-demand
   revalidation is on the roadmap).
9. **Later edits.** Edit `post.md` directly and re-run `semi publish`. Don't
   re-paste a whole Doc over a styled file, or the style edits are lost. If
   the Doc changed after import, have Claude diff it against `post.md` and
   apply only the changed paragraphs. Stable block ids keep comments attached
   to unchanged blocks.

### Writing style guide

The import step applies the author's own conventions from a style guide in
the content repo, so the workflow itself stays generic and anyone running
Semipress can set their own preferences. It sits alongside
`diagram-style.yml`, which does the same job for diagrams.

**Status: created** in the reference publication's content folder as `writing-style.md`
(first version: the entity-naming rule, code and prompt formatting, and what
to leave untouched). It is plain prose that Claude reads at import time, so
add rules to it as they come up, such as:

- naming and capitalization conventions for terms and entities
- how code, identifiers and prompts are formatted
- preferred spelling, punctuation and quote style
- anything to leave untouched

The import should read this file if it exists, apply it, and report which
rules it changed text for. Rules that are purely stylistic are applied
silently to formatting only; it never rewrites the author's wording.

### Post folder conventions

- Posts stay at `posts/<folder>/post.md`; `walkContent` looks for exactly that
  name. Flat `posts/<slug>.md` files are **not** picked up.
- Name the folder after the slug. The URL comes from the frontmatter slug, so
  the two can drift; the Studio renames the folder when you change the slug
  and offers **Rename folder** for one that's already out of step.
- The folder is also the home for per-post material: newsletter and social
  promo copy and images, video thumbnails and scripts. `semi publish` reads
  only `post.md`, so these files are never synced. Videos themselves live on
  YouTube or Bunny, never in the repo or in Supabase.

### Why not the Google API in the CLI

Using the Drive/Docs API from `semi` is free of charge, but it needs a Google
Cloud project, an OAuth consent screen and token handling. The connector
route needs none of that and keeps `semi publish` a pure files-to-DB sync.
The cost is that importing a Doc needs a Claude session. If that becomes a
bottleneck, a `semi import-doc` command is the upgrade path.

## Diagram authoring workflow (Studio, Phase 4)

**Status: built** (`docs/specs/2026-12-08-make-diagram-design.md`). The
diagrams themselves still go through the same publish pipeline as any
hand-made diagram.

### Make diagram and Refine diagram

In a post's **Write** tab, select a passage and click **Make diagram** in the
editor's top bar. Put the cursor on an existing `::diagram` line and the same
button becomes **Refine diagram**, which starts from that saved file (HTML
diagrams only; a very large file, like Part 1's saved mermaid pages, points
you to Claude Design instead).

The dialog offers two formats:

- **Diagram** (default): an HTML page with one fixed-size canvas, 1600 px wide,
  built from separate absolutely positioned boxes and labels, the shape the
  renderer crops to.
- **Entity relationship diagram**: Claude writes mermaid `erDiagram` source and
  the Studio wraps it in a small page (`<!-- semipress:erd -->`) that draws it
  in the theme's font and colours. The source sits in the file, so Refine can
  read it back.

Add optional instructions, click **Generate**, and Claude Code runs on your
machine: headless `claude -p` with your own Claude plan, no API key and no
tools, the same way as Suggest metadata (the shared runner is
`studio/lib/claude.ts`). Claude only answers; the Studio writes the files. A
run takes from about 30 seconds to a couple of minutes, uses some of your
plan, and can be cancelled.

Each answer is a version (v1, v2, …). **Change…** sends a follow-up request
("make it top-down") with the shown version, and you can flip between versions
while the dialog is open; closing it drops unsaved versions. The preview shows
the diagram live; **Preview as published** runs it through the real renderer
(crop and watermark).

**Save diagram** writes `diagrams/<topic>/<name>.html`. The folder defaults to
the one this post's diagrams use most, and the file name, alt text and caption
come from Claude's answer, all editable. A new diagram never overwrites a file;
refining overwrites its own file, since diagram paths are permanent. Saving
inserts `::diagram{src alt caption}` after the selected paragraph (or updates
the refined line's alt and caption); save the post as usual afterwards. The
diagram file is committed when the post is published.

**Open in Claude Design** copies the same prompt and style brief, for making
the diagram by hand there and saving it into `diagrams/<topic>/` yourself.

### What Claude is told

The prompt holds the selected passage, any instructions, the post's title and
Markdown body for context, the style brief below, and, when refining, the
current version and the requested change. It asks for JSON: a file name, alt
text, a caption, and the HTML or mermaid source. A Diagram must be an HTML
document whose body starts with a fixed-width root `<div>`; an ERD must start
with `erDiagram`. Anything else is reported as "not a usable diagram".

### Style guide

The style brief comes from two places in the content folder, plus a few fixed house rules:

- **From `site.yml`'s `theme`** (shared with the site): the font (the body
  font), the text colour and the main accent. Each colour's light **tint** for
  fills is worked out as 25% colour, 75% white (which turns `#1a6f9e` into
  `#c6dbe7`). With no theme, the site's defaults apply.
- **From `diagram-style.yml`** (diagrams only): the diagram background, an
  optional second accent for telling two groups apart (its tint is worked out
  the same way), the canvas and the watermark clearance. No third accent hue:
  a diagram with 3+ groups varies shade within one hue instead.
- **House rules** (in `studio/lib/make-diagram.ts`): flat, no gradients or
  shadows; simple boxes and cards rather than heavy notation unless asked;
  separate absolutely positioned elements, not one big SVG; no scripts; the
  font loaded from Google Fonts. A theme font that isn't on Google Fonts
  falls back in generated diagrams.

- **Layout** (`layout` in `diagram-style.yml`): `centered`, the default,
  tells Claude to centre a canvas diagram's content with even space on each
  side; `left` aligns it to the left padding. Mermaid ERDs are laid out by
  mermaid and cropped to their content.

Changing colours (the theme or `diagram-style.yml`) affects diagrams generated
or refined afterwards. A diagram's colours are written into its own file, so
existing diagrams keep theirs, and publishing doesn't recolour them: the
publish step re-renders a diagram only when its file (or the watermark)
changes. To bring one up to date, open it with **Refine diagram** and ask for
the new colours; an ERD made in the Studio is re-wrapped with the current
colours whenever it's refined and saved.

- **Canvas** (fixed-canvas Design-style diagrams only — mermaid ERDs
  and other naturally-sized SVGs are exempt): 1600px logical width,
  16:9/4:3/1:1, 64px padding, exported at 2x, flat style
- **Watermark:** applied automatically by the render pipeline after
  generation. Claude Design / Claude Code never draws one — the style
  brief instead tells it to leave the bottom-right 20%×15% corner free
  of real content, so the renderer can overlay the logo in place
  instead of falling back to its canvas-extending band.

A check that warns (never blocks) at publish time when a diagram breaks the
guide is planned, not built (see `roadmap.md`).
