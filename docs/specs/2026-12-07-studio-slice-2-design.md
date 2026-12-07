# Studio slice 2: pages, series and site settings

Status: built (branch `studio-slice-2`). Date: 2026-12-07.

## Goal

Let the author edit everything in the content folder that isn't a post
without touching Markdown frontmatter or YAML: pages, series and the rest of
`site.yml`. Slice 1 built posts; the theme work built the Site tab with a
Theme section. This slice fills in the rest, following the same rules: the
files are the source of truth, Save writes only the lines you changed, and
nothing goes live until Publish.

## Scope

In:

- Home tabs: **Posts | Pages | Series | Site**.
- Pages: a list, **New page** (with an "Add a link in" option), and an editor
  that reuses the post editor.
- Series: a list, **New series**, and a small form.
- Site: the sections General, Homepage, Navigation, Footer, About,
  Newsletter and Images, above the existing Theme section.
- Labels and descriptions for the page, series and site fields in
  `semi schema`.
- `hero.subheadline`, `nav` and `bio` become optional in `site.yml`.

Not in: deleting pages or series (publishing never removes them from the
site, so the Studio would delete only the file; see the roadmap's "Remove a
post from the site"), creating a series from the post editor, Suggest
metadata for pages, uploading images (pick from `assets/` only).

## 1. Screens

**Tabs.** The `Tabs` component gets Pages (`/pages`) and Series (`/series`)
between Posts and Site. Publish and Push stay in the header on every tab.

**Pages tab.** Each page in `pages/*.md` with its title and address
(`/<slug>`), and **New page**.

- New page asks for a title, suggests a slug (editable), and has **Add a link
  in: Nothing / Nav / Footer** (default Footer). It refuses a reserved slug
  (`p`, `series`, `topics`, `feed`, `api`, `go`) and a slug another page
  already uses, then creates `pages/<slug>.md`:

  ```markdown
  ---
  title: <title>
  slug: <slug>
  ---
  ```

  With Nav or Footer, it also appends `{ label: <title>, href: /<slug> }` to
  that list in `site.yml` (creating the list, and `footer`, if missing). Then
  it opens the new page.
- A page opens at `/pages/<name>` in the post editor: Details form, Write tab
  with live preview, word count, Save, the split divider, the external-change
  warning. Differences from a post:
  - the Details form uses the page fields (title, slug, description,
    comments);
  - no Delete and no Suggest metadata;
  - the preview shows the title only (pages have no subtitle);
  - when the slug differs from the file name, a banner says the page
    publishes at `/<slug>` and the file isn't renamed.

**Series tab.** Each series in `series/*.yml` with its title and how many
posts use it, and **New series**.

- New series asks for a title and a slug (suggested from the title), refuses
  a slug already in use, and creates `series/<slug>.yml` with `slug` and
  `title`. Then it opens the series.
- A series opens at `/series/<slug>` as a form: Title and Blurb, with the slug
  shown read-only ("Posts point at a series by its slug, so it can't change
  here"). Save, external-change warning, Unsaved marker as elsewhere.

**Site tab.** One page with sections, Theme last:

| Section | Fields |
|---|---|
| General | `site_title`, `description`, `author`, `home_label`, `empty_state` |
| Homepage | `hero.headline`, `hero.subheadline` |
| Navigation | `nav` |
| Footer | `footer.copyright`, `footer.links` |
| About | `bio` |
| Newsletter | `subscribe_url` |
| Images | `images.logo`, `images.icon`, `images.favicon`, `images.watermark` |
| Theme | (built) |

- Link lists (`nav`, `footer.links`) are rows of Label and Address with move
  up, move down, remove and **Add link**.
- `bio` is a Markdown text area.
- Each image field is a dropdown of the image files in `assets/` (png, jpg,
  jpeg, webp, svg, ico; the watermark excludes ico) with a thumbnail and a
  "None" choice.
- One Save button for the whole tab, covering the Theme section too.

## 2. Schema

`cli/src/schema.ts` already lists every page, series and site field. Each
gains a `label` and a one-line `description`, as post fields have; the
existing `notes` stay for `semi schema`. The Studio builds the page form and
the series form from these, and labels and hints the Site fields with them.
Which field sits in which Site section is defined in the Studio, since it's
only layout.

`hero.subheadline`, `nav` and `bio` become `required: false`.

## 3. Optional `hero.subheadline`, `nav` and `bio`

- `parseSiteYml` checks their type only when present.
- The sync stores an empty value when they're absent (`""` for the
  subheadline and bio, `[]` for nav), so the existing `not null` columns need
  no migration.
- The homepage hides the bio block when the bio is empty. An empty nav shows
  only the Home link (already the case).

## 4. Saving

- **Pages** save through the same code as posts (`rebuildPost`), generalised
  from a post path to any Markdown file the Studio resolves: only the changed
  frontmatter lines are rewritten, and the body is written as typed.
- **Series** and **`site.yml`** save with `editYaml`: a changed top-level
  field rewrites only its own lines. A changed nested field rewrites its
  parent block (for example `hero:`), and a changed link list rewrites that
  list. Edits inside nested blocks are not spliced line by line.
- Every save checks for changes outside the Studio (409, then Reload or Keep
  mine), writes atomically, and doesn't publish.
- Paths: a page is `pages/<name>.md` and a series `series/<name>.yml`, with
  `<name>` matching `^[a-z0-9-]+$`; nothing else is accepted.

## 5. Validation and errors

Save never writes a file Publish would reject. Before writing, the Studio
runs the CLI's own checks on the result:

- `site.yml`: `parseSiteYml`, plus `resolveSiteImages` and the theme font
  check.
- Pages: a new exported `validatePage` (slug format, not reserved), used by
  the sync too.
- Series: a new exported `validateSeries` (slug format, title present), used
  by the sync too.

A failure returns the CLI's message naming the field (422) and writes
nothing. A file the Studio can't parse opens as an error that says to fix it
in a text editor, instead of a form.

Images and fonts are served to the Studio by the existing asset route,
extended to image types. SVGs are served with
`Content-Security-Policy: sandbox` so scripts inside them can't run, and
only files inside `assets/` are served.

## 6. Testing

Nothing touches the database.

- CLI unit tests: `parseSiteYml` accepts a `site.yml` without
  `hero.subheadline`, `nav` and `bio`; `validatePage` and `validateSeries`.
- Studio unit tests:
  - saving a page, a series, and each kind of `site.yml` field (top-level,
    nested, link list, image) changes only the expected lines;
  - New page with each "Add a link in" choice, including a `site.yml` with
    no `footer`;
  - reserved and duplicate slugs refused for pages and series;
  - image paths outside `assets/` and non-image types refused; SVGs get the
    sandbox header.
- End-to-end:
  - create a page with a footer link, edit its body, check the preview;
  - create a series and edit its blurb;
  - reorder nav links and save;
  - pick a logo from `assets/` and save.
