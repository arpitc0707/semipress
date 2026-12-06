# Studio slice 1: post list, editor, metadata suggestions and publish

Status: built (branch `studio-slice-1`). Date: 2026-12-05.

## Goal

Let the author create and edit posts, and publish them, without editing
Markdown or YAML frontmatter by hand. Slice 1 is the first usable Studio:
a local app started by `semi studio` that edits the Markdown files in the
content folder directly, as `CLAUDE.md` requires. The files stay the source of
truth; the Studio never reads from or writes to the database except through
the same publish path the CLI uses.

## Scope

In slice 1:

- Posts in any status: a published post is edited like a draft, then
  published again to update the live version.

- A post list, and creating new posts.
- A post editor: a frontmatter form built from the CLI's schema, a Markdown
  text area for the body, and a live preview in the site's styles.
- Suggest metadata: drafts `description`, `summary`, `answers`, `faq` and
  `topics` with headless Claude Code.
- Publish: dry run, review, confirm, publish the whole content folder.
- Git: commit the published files after a successful publish, and a Push
  button.

Not in slice 1 (later slices): the Tiptap rich editor (the round-trip spike
showed `:::prompt` blocks are collapsed onto one line, so it needs custom
nodes first), editing pages, series and `site.yml`, Make diagram, Copy for
Substack, testimonials, renaming post folders.

## 1. Architecture

Three parts, each with one job.

**`cli/` gets one refactor.** The publish loop in `runPublish`
(`cli/src/index.ts`: series, then `site.yml`, then posts, then pages) moves
into an exported function:

```ts
publishContent(contentDir: string, opts: { dryRun: boolean })
  → { series, site, posts, pages, summary }
```

`semi publish` becomes a thin wrapper that calls it and prints the result, so
the CLI and the Studio share one publish path. Each item result gains
`sources: string[]`: every content-folder file that fed it, relative to the
content folder (a post's `post.md` plus the diagram files it references;
`site.yml` plus the images it points at; a series or page file). The CLI's
`--json` output keeps its current shape; `sources` is the only addition.

**`studio/` is a new Next.js workspace** that runs only on the author's
machine. Its server code imports from `cli/`: `getSchema()` for the form,
`walkContent()` for the post list, `parseFrontmatter()` and `renderHtml()`
for the preview, and `publishContent()` for publishing. Only the Studio's
server reads and writes files; the browser never does.

**`semi studio --content-dir <path> [--port 4000]`** is a new CLI command. It
starts the Studio on `127.0.0.1` and opens the browser.

Unchanged: `web/` (it only shares its CSS with the preview), the database,
the sync rules, and the one-way flow from files to the database.

## 2. Screens

**Post list (`/`).** A table of every post: title, slug, status (draft,
scheduled, published), series, and when the file was last edited. A row opens
the post. **New post** asks for a title, suggests a slug (editable, checked
against reserved slugs and existing posts), creates
`posts/<slug>/post.md` with `title`, `slug` and `status: draft`, and opens it.
The header shows the content folder's Git state and holds **Publish** and
**Push**.

**Post editor (`/posts/<folder>`).**

```
┌───────────────────────────────────────────────────────────────┐
│ ← Posts   <title>            ● Unsaved   [Save] [Publish]      │
├──────────────────────────────┬────────────────────────────────┤
│ [Details] [Write]            │  Preview (site styles)         │
│                              │                                │
│ Details: frontmatter form    │  Title, subtitle, body,        │
│ Write:   Markdown text area  │  prompt blocks, diagrams       │
└──────────────────────────────┴────────────────────────────────┘
```

**Details** is a form generated from `getSchema()`, so a field added to the
CLI appears without Studio changes:

| Field type | Control |
| --- | --- |
| text | text box |
| `level`, `status` (enums) | dropdown of the allowed values |
| `series` | dropdown of the slugs in `series/*.yml` |
| `series_order` | number, shown only when a series is chosen |
| `publish_at` | date and time picker |
| booleans | toggle |
| string lists (`answers`) | add/remove rows |
| complex fields (`faq`, `attributes`) | a small YAML box |

Each field shows a readable label and a one-line hint. To support that,
`getSchema()` gains `label` and `description` for every field (for example
`answers`: label "Questions it answers", description "Questions this post
answers, in readers' own words"), and `semi schema` prints the descriptions
too, so the explanation lives in one place. Required fields are marked.
Frontmatter keys the schema doesn't know are kept and shown in an "Other
fields" YAML box.

**Write** is a Markdown text area. The preview re-renders as you type, using
the sync's `renderHtml()` and the site's CSS. Each diagram shows as the PNG
the publish would produce (same crop and watermark), rendered on first view
and cached until the diagram or the watermark changes.

**Save** writes `post.md`. A dot marks unsaved changes, and leaving the page
with unsaved changes asks for confirmation.

### Suggest metadata

At the top of Details: an optional **Instructions for this run** box (for
example "make the description punchier") and a **Suggest metadata** button.

- The Studio server runs headless Claude Code on the author's machine with
  the author's own Claude plan (no Anthropic API key; this replaces the
  original plan's "through the API"):
  `claude -p --output-format json --json-schema <schema> --no-session-persistence`,
  with no tools enabled, so it can only read the prompt and answer.
- The prompt contains the post body, the current frontmatter, each target
  field's description, and the instructions box if filled. The JSON schema
  limits the answer to `description` (at most 160 characters), `summary`,
  `answers` (list of strings), `faq` (list of `{q, a}`) and `topics` (list of
  strings).
- Each suggestion appears beside its field with **Use**, which copies it into
  the field (unsaved, still editable). **Use all** fills every suggested
  field, including ones already filled; an **Undo** link restores the
  previous values until the next edit or save. Unused suggestions disappear
  on the next run or when leaving the post. Nothing is written until Save.
- Every click is a fresh, independent run. While one runs, the button reads
  "Suggesting…" and is disabled.
- If `claude` can't be run (not installed), the button is disabled with the
  reason. If Claude Code isn't signed in, the first run shows its error.
  Failures show an error and can be retried. Saving and
  publishing never depend on it.

## 3. Saving files safely

- **Change only what changed.** Frontmatter is edited in place with the
  `yaml` package's Document API, which keeps comments, key order and quoting.
  The body is written exactly as typed, and opening and saving with no edits
  must produce an identical file. When a field changes, only that field's
  lines are rewritten (keeping a trailing comment, quoting and flow style);
  a cleared field's lines are removed and a new field is appended, so every
  other line stays byte-identical. If the frontmatter isn't a plain block
  map, or the splice wouldn't parse to the intended values, Save falls back
  to re-serializing the block, which keeps values, comments and key order.
- **Atomic writes.** Write to a temporary file in the same folder, then
  rename over `post.md`.
- **External edits.** The Studio records the file's hash when it opens a
  post and checks it every few seconds. If the file changed on disk (another
  editor, Claude Code), it warns at once; on Save it refuses to overwrite and
  offers **Reload** (discard Studio edits) or **Keep mine** (overwrite).
- **Path safety.** The browser sends a post folder name, never a path. The
  server accepts only names matching the slug pattern and only touches
  `posts/<folder>/post.md` inside the content folder.
- **New post** refuses if the folder already exists.
- **Slug edits** don't move the folder. When `slug` differs from the folder
  name, the editor shows a warning (the roadmap's folder/slug mismatch item).

## 4. Publishing

1. **Save first.** If the open post has unsaved changes, Publish offers
   **Save and continue**, because publishing reads the files on disk.
2. **Dry run.** `publishContent({ dryRun: true })`. The panel lists items that
   would sync, grouped by series, site, posts and pages, with unchanged items
   collapsed. With nothing to sync it says "Nothing to publish" and offers no
   confirm. Validation errors show the file and message and disable Publish.
3. **Confirm.** **Publish N items** runs `publishContent({ dryRun: false })`
   and shows progress (diagram renders take seconds). One publish at a time.
   If any content file changed since the dry run, the Studio reruns the dry
   run instead of publishing.
4. **Commit.** After a successful publish, if the content folder is a Git
   repository, the Studio runs `git commit -m "Publish: <slugs>" -- <files>`,
   where `<files>` are the `sources` of the synced items that have changes.
   The pathspec keeps other modified or staged files out of the commit. It
   never pushes. Not a Git repository: skip with a note. Commit failure: the
   publish still stands; show the reason as a warning.
5. **Done.** The panel lists what was published with each item's path on the
   site (such as `/p/<slug>`; full links need a site URL, which `site.yml`
   doesn't have yet), and notes that the site refreshes within about five minutes (ISR,
   `revalidate = 300`).

**Push.** The header shows "N commits not pushed" and a **Push** button that
runs `git push` to the current branch's upstream with the user's existing Git
credentials. Never force. No upstream: disabled with the reason. Rejected
because the remote has new commits: "The remote has changes you don't have;
pull first". The Studio never pulls or merges by itself.

## 5. Errors, security and testing

**Errors.** `semi studio` exits with a clear message when the content folder
is missing or has no `site.yml`, the port is taken, or `cli/.env` lacks a
variable publishing needs (naming it). Publish errors use the CLI's existing
types (`validation`, `network`, `config`, `conflict`) with the file and
message. Suggest metadata and Push fail on their own without blocking Save or
Publish.

**Security.** The server binds to `127.0.0.1` only. At start, `semi studio`
generates a random token and opens the browser with it; every request that
changes anything (save, new post, suggest, publish, commit, push) must carry
the token, and requests whose `Origin` isn't the Studio's own are rejected.
This stops other websites open in the same browser from driving the Studio
through `localhost`.

**Testing.**

- Publish refactor: existing CLI tests pass; `semi publish --json` output is
  unchanged apart from `sources`.
- Files: open-and-save without edits is byte-identical (frontmatter with
  comments, lists and nested values, and an existing post); one field edit
  changes only that field's lines; `..` and slashes in folder names are
  rejected; an on-disk change triggers the conflict; new post refuses an
  existing folder.
- Git: in a temporary repository, the publish commit contains exactly the
  published sources and leaves other staged files staged; push errors are
  reported.
- Suggest metadata: a fake `claude` command returns fixed JSON, so tests
  never use a real plan; the prompt includes the instructions box.
- End to end (Playwright): list, create, edit, save, preview and dry run
  against a temporary copy of a content folder. The real publish runs only
  when the tests point at a throwaway Supabase project; otherwise
  `publishContent` is mocked. Never run Studio tests against a live
  publication's database.
