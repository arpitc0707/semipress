# Extensions platform

Status: v1 built (§1–§13). §14 designed, not built. Date: 2026-12-10.

## Goal

Let features live outside the core as extensions: packages that anyone can
build, publish and install, and that add to the CLI, the public site and the
Studio without anyone editing core files. The core stays small and
publication-neutral; an extension is how a publication gets a feature the
core doesn't ship (for example selling products, or a custom editor for a
kind of content).

v1 is the smallest platform that two real extensions need, built alongside
them so the API is shaped by use rather than guessed:

- a **site extension**: products in its own content folder, settings in
  `site.yml`, its own tables, a directive that places an interactive widget
  in posts and pages, API routes and a page on the site, and secrets on the
  host (a checkout flow is the motivating case);
- a **Studio extension**: a panel in the Studio that edits files in its own
  content folder.

Features planned as extensions rather than core: comments (with private
reactions, questions and @mentions), testimonials, sponsorships (sponsor
files, stats, click redirects) and paid video. They need seams the first two
extensions don't; §14 designs them now so the API won't need breaking
changes, and each is built with the first extension that uses it. Free
YouTube embeds (`::video{youtube}`) and reader auth stay in the core.

## Decisions

- **Full trust, curated.** An extension is ordinary code that runs with the
  same access as the core: the CLI's database connection during sync, the
  site's server environment, a panel in the Studio. Safety comes from the
  author choosing what to install. There is no permission system in v1.
  Namespacing (below) is a convention the core checks where it cheaply can,
  not a security boundary. The one real sandbox is the Studio panel (§10),
  because it runs in the author's browser next to the Studio's own session.
- **Installed at build time.** The site is a Next.js build, so installing a
  site extension means adding a package and redeploying, never a runtime
  upload. `semi extension add` does the editing; the author commits and
  deploys.
- **Content stays files.** An extension's content lives in a folder it owns
  inside the content folder, synced one way by `semi publish` like
  everything else. Reader-generated data an extension collects lives only in
  its tables.

## Scope

In: the extension package shape and `defineExtension`; `semi extension add`,
`remove` and `list`; generated registries for the CLI, site and Studio;
`site.yml` `extensions` entries with validated settings; an extension's
content folder and sync step; extension directives with site HTML, an
optional client widget and an email fallback; site routes under
`/api/ext/<id>/` and `/ext/<id>/`; declared secrets; extension migrations
(applied by hand); a Studio panel with a file API.

Designed but built later (§14): Studio server handlers; top-level route
prefixes; post-page slots; reader context and a mail helper.

Not in: a registry, marketplace or licence keys; extensions in the Studio
beyond one panel (no editor toolbar buttons, no Studio settings UI); a
permission system; a migration runner; extensions
changing core tables, core directives or core routes; publishing extension
content as members-only files (see roadmap).

## 1. The package

An extension is an npm package (a registry package, a Git URL or a local
folder all work, since npm installs all three). Its `package.json` has:

```json
{
  "name": "semipress-ext-hello",
  "semipress": { "id": "hello", "api": 1 },
  "exports": {
    ".": "./dist/index.js",
    "./cli": "./dist/cli.js",
    "./web": "./dist/web.js",
    "./web-client": "./dist/web-client.js",
    "./studio": "./dist/studio.js"
  }
}
```

- `semipress.id`: lowercase letters, digits and hyphens, unique among
  installed extensions. It namespaces everything the extension owns.
- `semipress.api`: the extension API version it was built for. The core
  supports a set of versions (v1: `[1]`); `add` refuses others and the
  generated registries assert it again at load.
- **Subpath exports keep code where it belongs.** The CLI imports `./cli`,
  the site's server code `./web`, the site's browser bundle `./web-client`,
  the Studio `./studio`. Each part is optional. Server code (secrets,
  database clients) never lands in the browser because the browser bundle
  only ever imports `./web-client`.
- Each subpath default-exports the result of a typed helper from
  `@semipress/extension-api` (a new workspace package at
  `packages/extension-api`, types and small helpers only, no runtime
  dependencies): `defineCliExtension`, `defineWebExtension`,
  `defineWebClientExtension`, `defineStudioExtension`. Shared metadata
  (`id`, `api`, `name`, `description`, `secrets`, `settings` schema) is
  exported from `.` with `defineExtension`.

## 2. Installing: `semi extension`

```
semi extension add <package-spec> --content-dir <path>
semi extension remove <id> --content-dir <path>
semi extension list [--json] [--check]
semi extension regenerate
```

`add`:

1. Runs `npm install <package-spec>` at the repo root (the workspace root, so
   `cli`, `web` and `studio` all resolve it).
2. Reads the package's `semipress` field; refuses a missing id, an id already
   installed, or an unsupported `api`.
3. Records it in `extensions.json` at the repo root:
   `[{ "id": "hello", "package": "semipress-ext-hello" }]`. This file is the
   single list of installed extensions; commit it.
4. Regenerates the three registries from `extensions.json` (§3).
5. Adds an entry to `site.yml` if none exists (§4), with the extension's
   example settings commented in, and prints: the secrets it declares, the
   migrations to apply (§9), and "commit, then redeploy".

`remove` reverses 1–4 and deletes the `site.yml` entry (Git keeps its old
settings), in this order: check that `site.yml` parses (a broken one stops
the command before anything changes); update `extensions.json` and
regenerate the registries; `npm uninstall`; take the `site.yml` entry out. If
that last edit fails, the command still succeeds (exit 0) and says to take
`extensions.<id>` out of `site.yml` by hand. It never deletes the extension's
content folder or tables; it prints where they are.

Only `publish`, `schema` and `studio` load the generated CLI registry, and
only when they run, so a missing or broken extension package never stops
`semi extension regenerate` or `remove`. A corrupt `extensions.json` is a
config error naming the file.

`regenerate` rewrites the registries from `extensions.json` and changes
nothing else.

`list` shows installed extensions, their versions, and whether `site.yml`
has an entry for each.

`extensions.json` and the registries are regenerated, never hand-edited; a
CI check (`semi extension list --check`) fails if they disagree, and names
`semi extension regenerate` as the fix.

## 3. Generated registries

One file per app, generated and committed:

- `cli/src/extensions.generated.ts`
- `web/extensions.generated.ts` (server) and
  `web/extensions.client.generated.ts` (browser)
- `studio/extensions.generated.ts`

Each statically imports the matching subpath of every installed extension
and exports an array. Static imports keep bundlers and tree-shaking working;
with no extensions installed each file exports `[]` and the apps behave
exactly as today.

## 4. `site.yml` entries and settings

```yaml
extensions:
  hello:
    folder: hello/        # optional; default <id>/
    settings:
      greeting: Hi
```

- An entry turns an installed extension on for this publication. Installed
  but no entry: the extension's code is present but does nothing (no sync,
  routes return 404, its directive warns). Entry but not installed: `semi
  publish` fails with a message naming the id and `semi extension add`.
- `settings` is validated by the extension's exported
  `parseSettings(raw: unknown)`, which returns the typed settings or throws
  with `settingsError(field, message)` from `@semipress/extension-api`. The
  core turns that into a validation error naming `site.yml`, the extension
  and the field, like other `site.yml` errors. Omitted `settings` passes
  `undefined`, so an extension can supply defaults.
- `semi publish` syncs each enabled extension's validated settings to a new
  `extension_setting` table (`extension_id text primary key, settings jsonb,
  updated_at`), public read under RLS like `site_setting`. Entries removed
  from `site.yml` delete their row. Settings are therefore public: secrets
  never go here (§8), and the docs say so.
- The content folder named by `folder` must be inside the content folder, not
  overlap a core folder (`posts/`, `pages/`, `series/`, `diagrams/`,
  `assets/`, `drafts/`, in any letter case) or another extension's folder. `walkContent` skips
  extension folders.

## 5. Sync

`publishContent` runs extension syncs after series, `site.yml` and
extension settings, and before posts and pages, so posts can refer to what
extensions publish (a directive naming a product, say).

An extension's `./cli` may export:

```ts
sync(ctx: {
  folder: string;            // absolute path of its content folder
  files: string[];           // every file in it, relative, sorted
  settings: unknown;         // validated settings
  sql: Sql;                  // a transaction on the CLI's postgres connection
  dryRun: boolean;
  warn: (message: string, file?: string) => void;
}): Promise<PublishItem[]>
```

- It returns items in the same shape the core reports (`synced`,
  `unchanged`, `would-sync`, `removed`, `would-remove`), so `semi publish`,
  `--json` and the Studio's Update site summary list them under the
  extension's name with no extra code.
- It should honour `dryRun` (write nothing). As a backstop the core runs
  each extension's sync in its own transaction and rolls it back on error or
  in a dry run, so a buggy extension can't leave its own tables half
  written.
- Tables an extension owns are named `ext_<id with hyphens as underscores>_*`.
  The core doesn't enforce this (full trust); the docs and the example do.
- Shared helpers the core already uses (content hashing for unchanged
  detection, orphan removal) are exported from `@semipress/extension-api`
  so extensions don't copy them.

## 6. Directives

An extension's `./cli` may export directives:

```ts
directives: {
  greet: {
    kind: "leaf",                                  // or "container"
    html(node, ctx): string,                       // site HTML, at publish time
    email(node, ctx): string | null,               // newsletter fallback, as Markdown; null drops it
    check?(node, ctx): string | undefined,         // a warning, e.g. unknown product
  }
}
```

- Directive names are global in Markdown, so the registry generator fails if
  two extensions, or an extension and the core, claim the same name. Core
  names, built or planned, are reserved: `prompt`, `diagram`, `subscribe`,
  `series-list`, `video`. (`::testimonials` and `::sponsor-stats` belong to
  the planned testimonials and sponsorships extensions.) Core `::video`
  handles `youtube` only; a paid-video extension adds its own directive
  rather than a new `::video` source.
- `email` returns Markdown, not HTML: the newsletter keeps only plain
  semantic HTML, so the Markdown is rendered with the rest of the post.
  Directives in it are rendered the same way, up to five nested levels;
  deeper ones are dropped.
- If `html`, `email` or `check` throws, publish fails with a validation
  error naming the extension, the directive and the file.
- A post's content hash includes a fingerprint of the settings of each
  extension whose directives it uses, so changing those settings re-renders
  the post on the next publish.
- `renderHtml` and `renderEmailHtml` call extension directives where they
  handle core ones today. `check` warnings go through the existing warning
  path (never block). A directive from an installed extension with no
  `site.yml` entry renders nothing and warns.
- `semi schema` lists extension directives with the extension's name.
- **Interactive widgets.** HTML is rendered at publish time and cached, so
  anything per-reader (a price that depends on the visitor's country, a
  button) is a client widget. A directive marks its spot:
  `<div data-semipress-widget="<id>:<name>" data-props='{"...": "..."}'>`
  with server-rendered fallback content inside (shown without JavaScript and
  until the widget mounts). `./web-client` exports `widgets: { name:
  ReactComponent }`; `PostBody` finds the markers after render, the same way
  it enhances prompt blocks today, and mounts each component with its props.
  Pages use `PostBody` too, so widgets work on both.

## 7. Site routes

Extension pages are always dynamic in v1 (no per-page caching).

Two catch-all routes in `web/`, added once:

- `web/app/api/ext/[id]/[...path]/route.ts` passes `GET`/`POST`/`PUT`/
  `DELETE` to the extension's `api` handlers.
- `web/app/ext/[id]/[...path]/page.tsx` renders the extension's `pages`
  inside the normal site layout, with `generateMetadata` from the extension.

```ts
// ./web
api: { "checkout": { POST(request, ctx) => Response } },
pages: { "thanks": { render(ctx) => ReactNode, metadata?(ctx) } },
```

`ctx` gives the extension its validated settings (read from
`extension_setting`), the site settings, the request's `searchParams`, and
the site's existing read-only Supabase client. Anything more privileged comes
from the extension's own declared secrets.

- An unknown id or path, or an extension without a `site.yml` entry, is a
  404. A thrown error is logged server-side and returns a generic 500; no
  details reach the browser.
- `ext` joins the reserved slugs (`p`, `series`, `topics`, `feed`, `api`,
  `go`, `ext`), in `RESERVED_SLUGS` and `semi schema`.
- Extension pages are dynamic by default (`revalidate = 0`); an extension can
  opt into caching per page.

## 8. Secrets

Extensions declare the environment variables they need:

```ts
secrets: [{ name: "HELLO_API_KEY", required: true, description: "..." }]
```

- Names must start with the extension's prefix in upper case (`HELLO_`), so
  extensions can't collide or read each other's keys by accident; the
  registry generator checks it.
- Values live only in the host's environment (and `web/.env.local` locally),
  never in `site.yml`, the database or Git.
- `semi extension add` and `list` print them. At runtime, a route of an
  extension whose required secret is missing returns 503 with a log line
  naming the variable, and its widgets render their fallback; the rest of
  the site is unaffected.

## 9. Migrations

An extension ships SQL files in `migrations/` (`0001_*.sql`, ...). The core
has no migration runner (the author applies the core's migrations by hand),
so v1 matches that: `add` and `list` print the absolute paths of an
extension's migrations in order, and `documentation.md` says to apply them
after the core's. Extension migrations create only `ext_<id>_*` tables with
their own RLS. A `semi migrate` that tracks both is on the roadmap.

## 10. Studio panel

An extension's `./studio` may export:

```ts
panel: { label: "Hello", entry: "panel/index.html" }  // a file in the package
```

- **Navigation.** Each enabled extension with a panel adds a nav item after
  the core ones, labelled from `label`.
- **Loading.** The Studio serves the package's panel files from
  `/ext-assets/<id>/...`, readable without the Studio cookie (GET only),
  because a sandboxed frame's requests carry no cookie. It loads the entry in an `<iframe sandbox="allow-scripts">`
  (no `allow-same-origin`): the panel can't read the Studio's cookies, call
  its API routes or touch its DOM. Downloads and pop-ups are allowed only if
  the panel declares them (`allow-downloads`, `allow-popups`). Every file
  from `/ext-assets/` carries `Content-Security-Policy: sandbox allow-scripts`
  plus those declared extras, so a top-level visit to a panel file also runs
  with an opaque origin, never the Studio's.
- **Navigation data.** The Studio's root layout reads the enabled panels on
  the server and passes them to the nav, so there is no extra request.
- **File API, over `postMessage`.** The panel sends
  `{ id, op, args }`; the Studio replies `{ id, ok, result | error }`. The
  Studio only answers messages whose `source` is that panel's iframe window.
  Operations:
  - `list({ dir? })`: files and folders under the extension's content
    folder;
  - `read({ path, encoding?: "utf8" | "base64" })`;
  - `write({ path, content, encoding? })`: creates folders as needed;
  - `remove({ path })`;
  - `context()`: the extension's settings and the site's `theme`, so a panel
    can match the publication's look.

  Every path is relative to the extension's content folder. The Studio
  rejects absolute paths, any `..` segment, and anything whose resolved real
  path (after following symlinks) is outside the folder. Each existing part
  of the path is checked with `lstat`; a symlink must resolve inside the
  folder, so a dangling symlink is refused too (a write would follow it).
  Resolving a path never creates anything; the file operations create the
  extension's folder on first use. Writes cap at 10 MB.
- **Git.** Writes are ordinary file changes, so they appear in the Studio's
  Git status and Push button like any edit.
- **Hosted later.** The protocol is the whole contract: a hosted Studio can
  answer the same messages over an authenticated HTTP API with no change to
  panels. This pairs with the *Pluggable sync target* extension point in
  `roadmap.md`.

## 11. Errors

- Install-time problems (unsupported `api`, duplicate id, directive name
  clash, secret without the prefix) fail `semi extension add` with exit code
  4 (config) and change nothing.
- Publish-time problems in an extension (bad settings, a `sync` that throws)
  stop `semi publish` like a core validation or database error, naming the
  extension. Its own transaction is rolled back; anything synced before it
  (series, `site.yml`) stays synced, exactly as when a core step fails
  today. Settings are validated before any syncing starts, so a typo in
  `site.yml` changes nothing.
- Runtime problems on the site are contained to the extension's routes and
  widgets (§7, §8).

## 12. Tests

- `extension-api`: `defineExtension` types compile against the example.
- CLI: `add`/`remove`/`list` against a temporary repo copy and a local
  example package (`packages/example-extension`, id `hello`, neutral: a
  `greet` directive, a `notes/` content folder synced to `ext_hello_note`, one API
  route, one page, one secret, a panel); refusal cases (bad `api`, duplicate
  id, directive clash, bad secret name); registry generation is
  deterministic.
- Sync: settings validation errors; extension items in `--dry-run` and
  `--json`; a throwing `sync` rolls back; folder overlap rejected; local
  Postgres as for other DB tests.
- Rendering: extension directive HTML, email fallback, unknown-directive and
  disabled-extension warnings; widget markers.
- Site: route dispatch, 404 for unknown/disabled, 503 on a missing secret,
  500 without details; the example widget mounting and its no-JavaScript
  fallback are checked by hand (see the manual check).
- Studio: path rejection (`..`, absolute, symlink escape), messages from
  other windows ignored, writes appear in Git status; the example panel
  listing, writing and reading a file is checked by hand.
- The site and Studio checks are unit tests plus the manual check in the
  implementation plan (install the example in a scratch folder, publish,
  open the panel, remove it). The web e2e suite runs against a live
  database, so it isn't used for extensions.

## 13. Docs and roadmap

- `documentation.md`: a new *Extensions* section (installing, `site.yml`
  entries, secrets, migrations) and a *Writing an extension* section built
  around the example package.
- `roadmap.md`: add *Extensions platform* under *Extension points*; list
  later work: the §14 seams and the testimonials, sponsorships and paid-video
  extensions that need them, a `semi migrate` runner, extension buttons in
  the Studio editor, Studio settings UI, members-only
  extension content, a registry, and publishing `@semipress/extension-api`
  to npm (until then, extensions depend on it by Git URL or local path).
- `CLAUDE.md`: add `extensions` to the `site.yml` line, `ext` to the reserved
  slugs, and a short *Extensions* rule: features that aren't core ship as
  extensions; nothing extension-specific goes into core code.

## 14. Designed now, built later

Seams the planned comments, testimonials and sponsorships extensions need.
Their shapes are fixed here so v1's API can grow into them without breaking
changes; each is built, with tests and docs, alongside the first extension
that uses it.

### 14a. Studio server handlers

Testimonials are approved in the Studio, but they are reader data in
Supabase, not files, so the panel's file API can't reach them.

- An extension's `./studio` may also export
  `handlers: { [op]: (args, ctx) => Promise<json> }`. They run in the
  Studio's server process on the author's machine (full trust), with `ctx`
  giving the extension's settings, its content folder path, and the same
  database connection `semi publish` uses.
- The panel calls them with one more message, `call({ op, args })`. The
  Studio routes it to `POST /api/ext/<id>/<op>` on itself, behind the
  Studio's existing token check, so the sandboxed panel still never holds the
  Studio's credentials. Arguments and results are JSON, capped at 1 MB.
- A hosted Studio implements `call` over its authenticated API, as with the
  file operations.

### 14b. Top-level route prefixes

Sponsor click links (`/go/<id>`) go into newsletters and on other sites, and
a testimonials page reads better at `/testimonials` than at
`/ext/testimonials/`.

- The package's `semipress` field may claim prefixes:
  `"routes": ["go"]`. A claimed prefix serves the extension's pages under
  `/<prefix>/...` in addition to `/ext/<id>/...`.
- `semi extension add` refuses a prefix that is a core reserved slug or
  already claimed by another installed extension. Claimed prefixes of enabled
  extensions join the reserved slugs, so `semi publish` rejects a page whose
  slug collides, and `semi schema` lists them with the owning extension.
- The site resolves a claimed prefix before the generic page route and the
  previous-site fallback, the same order as core routes. Implemented with
  one generated rewrite per prefix in `web/next.config.ts` (from the
  registry) to `/ext/<id>/...`, so no per-extension route files are added
  to `web/app`.
- `go` moves out of the core's reserved slugs when the sponsorships
  extension ships, because the extension claims it.

### 14c. Post-page slots

Comments sit beside paragraphs, below the post and in the navbar; a sponsor
banner sits on the post page. None of that is placed by the author in
Markdown, so directives don't fit.

- The core renders a fixed set of named slots: `post.margin` (once per
  block, with its stable block id), `post.after`, `post.sidebar` and
  `nav.right`. Pages get `page.after`.
- An extension's `./web-client` exports `slots: { "post.margin": Component,
  ... }`. Each slot component gets `{ postId, blockId?, settings, reader }`.
  Several extensions may fill one slot; they render in `extensions.json`
  order.
- Stable block ids stay in the core (they are part of sync); the published
  HTML already carries them, so `post.margin` is mounted next to each block
  the same way widgets are (§6).
- Server-side data for a slot comes from the extension's own API routes; slot
  components are client-only, so cached pages stay cached.

### 14d. Reader context and mail

Reader auth is core (built in the readers phase): Supabase Auth with magic
links and Google, the `profile` table, and the sign-in UI in the navbar's
right-hand slot. The sign-in UI shows only when an enabled extension
declares `"readers": true` in its `semipress` field, so a site with no
reader features has no sign-in.

- Site route and page `ctx` gains `reader`: the signed-in profile
  (`id`, `full_name`, `handle`, photo) or `null`, and
  `requireReader()`, which returns a 401 for API routes and redirects to
  sign-in for pages. Slot and widget components get `reader` as a prop.
- Extension tables reference `profile(id)` and write RLS policies against
  `auth.uid()` like core tables.
- `ctx.sendMail({ to, subject, html, text })` sends transactional mail
  through the core's Resend setup (the one that will send magic links), so an
  extension (an @mention alert, an answered question) needs no mail secrets
  of its own. Built ahead of reader context (see
  `2026-12-10-email-sending-design.md`); it doesn't need a signed-in reader.
  Newsletter sending stays out of scope (CLAUDE.md, Email v1).
