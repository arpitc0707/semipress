---
name: semipress-cli
description: Use when publishing a Semipress publication's content with the `semi` CLI, checking what a publish would change before running it for real, or looking up which frontmatter fields/directives the CLI actually understands.
---

# The `semi` CLI

`semi` is the one-way sync that publishes Markdown/YAML content from a local
folder (your content repo, e.g. `~/my-publication` — see the root `CLAUDE.md`) into
Supabase. It is the **only** writer to the database; the public site only
reads. Never try to write to Supabase directly to "publish" something —
always go through `semi`.

## Running it

From the repo root (or `cli/`), run the TypeScript source directly
(no build step needed, and always up to date with the code). The npm script
also loads `cli/.env`, so no separate env step is needed:

```
npm run --silent semi -- <command> [options]
```

`--silent` keeps npm's own banner out of the output, so `--json` output stays
parseable. The equivalent without npm, from `cli/`, is
`node --env-file-if-exists=.env --import tsx src/index.ts <command> [options]`.

If a human has already run `npm run build` and linked/installed the `semi`
bin, `semi <command> [options]` or `node dist/index.js <command> [options]`
work the same way. Prefer the `tsx` form above when in doubt — it can't be
stale.

Every command accepts `--help` and exits `0`. Run `semi --help` first if
anything below is unclear or might be out of date.

## Commands

### `semi publish --content-dir <path> [--dry-run] [--json]`

Syncs every post, page, and series under `<path>`, plus the site-wide
`site.yml` (site title, hero copy, nav, creator bio, footer, branding fields and the
logo/icon/favicon images it points at), into Supabase. Only changed files are
written (content-hash gated) — re-running on unchanged files is a no-op.

A post's pictures live next to it (`posts/<folder>/images/photo.png`) and are
written as `![alt](images/photo.png)`; publish uploads them and rewrites the
addresses. They must be inside the post's own folder, PNG/JPG/GIF/WebP/AVIF, at
most 10 MB; a dry run reports a missing or oversized one.

`site.yml` syncs into a singleton `site_setting` row (there is only ever
one). Its `creator_bio` field (old name `bio`, still accepted) is Markdown and gets rendered to HTML on sync, the
same as post/page bodies.

- `--dry-run` — validates everything (including DB-dependent checks, like
  whether a post's `series:` field matches a real series) and reports what
  **would** happen, without writing anything or rendering/uploading
  diagrams. Always safe to run.
- `--json` — prints one JSON object instead of text. Use this whenever you
  (the agent) are the consumer — it's much cheaper to parse than the text
  output.

### `semi schema [--json]`

Describes the content model this CLI actually parses and persists today:
required/optional frontmatter fields for posts/pages/series, the `prompt`
and `diagram` directive syntax, and reserved slugs. No database connection
needed — safe to run offline, and the fastest way to check a field name or
directive syntax without opening `CLAUDE.md` or guessing.

Note: `author` and `topics` are accepted in post frontmatter but not
persisted yet (single-author v1, no topics table) — the schema output says
so explicitly via each field's `notes`.

### `semi migrate [--dry-run] [--baseline [--through NNNN | --extension <id>]] [--contract] [--json]`

Brings the database to the schema this version expects: applies pending
migrations (core, then installed extensions), recording them in the
`semipress_migration` table. Needs `SUPABASE_DB_URL`, no content folder.

- Run `migrate --dry-run --json` first and read `pending` and `heldBack`.
- Exit code 4 with "isn't tracked yet" means a database set up by hand: run
  `migrate --baseline` once (check `--baseline --dry-run` first). If an
  extension's migrations were applied by hand too, then
  `migrate --baseline --extension <id>`.
- `heldBack` lists contract migrations (they remove something the deployed
  site may still read). Don't pass `--contract` until the user says the new
  site is deployed.
- `publish` stops with exit code 4 when a tracked database is behind, or when
  the database has no Semipress tables yet: run `migrate`, then publish again.
- Never edit an applied migration; add a new one.

### `semi init --content-dir <path> --name <text> --byline <text> [--welcome-post] [--no-git] [--json]`

Creates a new content folder for a publication: `site.yml`, an About page, a
`CLAUDE.md`, `drafts/` and `assets/`, and a local Git history with no remote. Use
it instead of writing those files by hand. It refuses a folder that already has
files (exit 3) and never changes an existing one. `--welcome-post` adds a
published placeholder post. The name and byline come from the writer; don't make
them up.

### `semi import <url> --content-dir <path> [--slug <slug>] [--draft] [--json]`

Imports one public post (Substack or any public page) as
`posts/<slug>/post.md` with its images in `posts/<slug>/images/`. Formatting is
converted and the words never change; buttons, subscribe forms and embeds are
dropped and listed in the result, so tell the writer about each. It is for the
writer's own writing only. It refuses paid-only posts, pages with no article and
a folder that already exists (exit 3), and reports an unreachable page with exit
5. Afterwards run `semi publish --dry-run`. Don't edit the imported text unless
the writer asks.

### `semi doctor [--content-dir <path>] [--json]`

Checks the setup (Node.js, Git, Chromium, Claude Code, credentials, database,
Supabase API, migrations, extensions, and with `--content-dir` the content
folder). Read-only and it never prints a secret. Run `doctor --json` first when
something fails or when helping someone set up: every `warn` and `fail` check has
a `fix` you can act on or explain. Exit code 4 means a check failed. Credentials
failing skips the database, API and migrations checks, so fix those first.

### `semi studio --content-dir <path> [--port <number>] [--no-open]`

Starts the local Studio (a browser editor for posts) and prints a link with a fresh token for this run. It runs until stopped with Ctrl+C. It's for the author to
use; as an agent, edit files and run `semi publish` instead.

## Safe workflow

1. **Dry run first.** Always run `publish --dry-run --json` before a real
   publish, unless the user has explicitly told you to publish for real
   without checking first.
2. **Read the result.** Check `summary.wouldSync` / `summary.unchanged`
   and look through `posts`/`pages`/`series` for anything unexpected before
   proceeding. **`summary.wouldRemove` above 0 means posts will be deleted
   from the site** (posts, pages or series whose files are gone): name them to the user and get a
   yes before publishing for real.
3. **If it's clean, run the same command without `--dry-run`.**
4. **If `ok` is `false`,** stop and report the `error.type` and `message`
   to the user rather than retrying blindly — see exit codes below for what
   each `type` means.

Don't publish for real on the strength of a dry run that's gone stale
(e.g. if the user edited files again since the dry run) — re-run the dry
run first.

## JSON shapes

`publish --json` on success:

```json
{
  "ok": true,
  "command": "publish",
  "dryRun": true,
  "series": [{ "slug": "...", "action": "unchanged" | "would-sync" | "synced" | "would-remove" | "removed", "previousSlug": "only when the slug changed" }],
  "posts": [{ "slug": "...", "action": "unchanged" | "would-sync" | "synced" | "would-remove" | "removed", "previousSlug": "only when the slug changed" }],
  "pages": [{ "slug": "...", "action": "unchanged" | "would-sync" | "synced" | "would-remove" | "removed", "previousSlug": "only when the slug changed" }],
  "summary": { "synced": 0, "unchanged": 0, "wouldSync": 0, "removed": 0, "wouldRemove": 0 }
}
```

`doctor --json`:

```json
{ "ok": true, "command": "doctor", "summary": { "ok": 10, "warn": 0, "fail": 0, "skip": 1 },
  "checks": [{ "id": "migrations", "title": "Migrations", "status": "ok" | "warn" | "fail" | "skip", "detail": "...", "fix": "only when not ok" }] }
```

`migrate --json` on success:

```json
{ "ok": true, "command": "migrate", "mode": "apply" | "baseline", "dryRun": false, "tracked": true,
  "applied": [{ "source": "core", "name": "0001_initial_schema" }], "pending": [], "heldBack": [],
  "warnings": [{ "message": "..." }] }
```

`schema --json` on success:

```json
{ "ok": true, "command": "schema", "schema": { "reservedSlugs": [...], "post": {...}, "page": {...}, "series": {...} } }
```

Any command on failure (note: this is printed to stdout, not stderr, when
`--json` is passed):

```json
{ "ok": false, "error": { "type": "validation", "message": "..." } }
```

## Exit codes

| Code | Type | Meaning |
|------|------|---------|
| 0 | — | Success |
| 2 | usage | Bad invocation — missing/unknown flag or command |
| 3 | validation | A content file is invalid (bad slug, reserved slug, unknown series reference, bad diagram src, ...) |
| 4 | config | Missing required environment variable (e.g. `SUPABASE_DB_URL`) |
| 5 | network | A Supabase/Postgres/Storage call failed |
| 6 | conflict | A unique-constraint violation in the database |
| 1 | unexpected | Anything else — treat as a bug, not a content problem |

## Example

```
npm run --silent semi -- publish --content-dir ~/my-publication --dry-run --json
```

If that comes back `"ok": true` with no surprising entries in `posts`/
`pages`/`series`, re-run the same command without `--dry-run` to publish
for real.
