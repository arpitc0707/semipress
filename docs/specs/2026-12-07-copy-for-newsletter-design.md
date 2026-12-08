# Copy for the newsletter

Status: built (branch `newsletter`). Date: 2026-12-07.

## Goal

Send a post as a newsletter from an external provider (Substack in the
examples) without retyping it. The Studio copies an email version of a post
to the clipboard, in the plain formatting the provider's editor keeps, ready
to paste into a new Substack post. The site sends no email itself (CLAUDE.md,
"Email v1").

## Scope

In: a **Copy for newsletter** dialog in the post editor with Teaser and Full
post versions; a new optional `site_url` in `site.yml`; warnings for things
that would break the email. Not in: sending email, scheduling, anything
provider-specific beyond plain HTML, videos (the `::video` directive isn't
rendered by the site yet; when it is, an email shows its thumbnail linking to
the post).

## 1. `site_url`

- Optional string in `site.yml`, for example `https://semitechnicals.com`.
  `parseSiteYml` checks it's an `http` or `https` URL with no path beyond `/`.
- On the Site tab under General, labelled "Site address". The live preview
  notes it isn't shown on a page.
- Not synced to the database yet; the RSS feed, sitemap and social previews
  will use it later.

## 2. The dialog

A **Copy for newsletter** button in the post editor's top bar opens a dialog:

- **Full post / Teaser** switch, Full post by default. The full post is the
  newsletter itself; the teaser is a short blurb for mentioning the post
  inside another issue.
- **Diagram** (teaser only): the post's diagrams and "None", defaulting to
  the first.
- **Title** and **Subtitle** (full post only), each with its own Copy button
  (Substack's editor has separate boxes for them, so they're not in the body).
  The teaser has neither: it isn't the email's own title.
- A preview of the email body.
- **Copy body**: writes the email as `text/html` plus a `text/plain` version
  through the Clipboard API, then confirms "Copied".

Warnings, shown above the preview, never block the copy:

- the post's status isn't `published` (the link and diagrams won't work
  until it's published);
- a diagram's image isn't online (each PNG URL is checked);
- the editor has unsaved edits (the copy uses the saved file);
- the post has no Summary (the teaser uses the search description, or
  nothing).

With no `site_url`, the dialog says to add it on the Site tab and Copy body is
disabled.

## 3. The email HTML

Built by a new CLI function, `renderEmailHtml`, from the parsed Markdown. It
rewrites directives into ordinary Markdown nodes and never emits raw HTML, so
only plain semantic tags reach the clipboard.

- Headings, paragraphs, lists, bold, italic, links, inline code, code blocks,
  quotes and rules are kept.
- `:::prompt{title}` becomes a blockquote whose first line is the title in
  bold.
- `::diagram{src alt caption}` becomes `<figure><img><figcaption><em>caption</em></figcaption></figure>`
  (the published PNG), centred like the editor's diagrams. Substack's editor
  turns a pasted figure with a figcaption into its own captioned image; an
  inline `text-align:center` is the fallback for editors that drop layout.
  (Updated 2026-12-08: it was an image paragraph and an italic paragraph,
  which pasted left-aligned.)
- Tables become bulleted lists (added 2026-12-08: Substack's editor has no
  tables). One item per row: the first cell in bold, then the other cells;
  with three or more columns each later cell is prefixed with its header. The
  dialog warns when a post has a table. A per-table "send as image" option is
  possible later for wide tables.
- Relative links and images become absolute against `site_url`.
- Raw HTML and every other directive (`::subscribe`, `::series-list`, ...)
  are dropped.

**Teaser:** the Summary (or the search description), the chosen diagram with
its caption, then a paragraph with a link "Read the full post →" to
`<site_url>/p/<slug>`.

**Full post:** the whole body, then "Read this on <site title>" linking to the
post.

A diagram's PNG URL is
`<SUPABASE_URL>/storage/v1/object/public/diagrams/<topic>/<file>.png`, where
`semi publish` uploads it, so the Studio computes it without reading the
database.

## 4. Testing

- CLI unit tests for `renderEmailHtml`: each element type, prompt and diagram
  conversion, link rewriting, dropped directives and raw HTML; `site_url`
  validation.
- Studio unit tests: teaser and full versions, warnings, the diagram URL.
- End-to-end: open the dialog, switch versions, copy, and read the clipboard.
- By hand, once: paste a copy into a Substack draft and check the formatting
  survives (build order step 1's email spike).
