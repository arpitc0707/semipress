# Configurable theme: fonts and colours from `site.yml`

Status: built (branch `theme`). Date: 2026-12-06.

## Goal

Let a publication set its own fonts and colours without touching code. Today
they are hardcoded in `web/`: four colours in `web/app/globals.css` and two
fonts (Source Serif 4, Inter) in `web/app/layout.tsx`. That breaks the rule
that nothing publication-specific lives in code. After this work, the author
sets them in `site.yml`, edits them in the Studio, and `semi publish` makes
them live with no rebuild.

## Scope

In:

- A `theme` section in `site.yml`: a heading font, a body font, and four
  colours (text, background, accent, muted).
- Fonts are font files in the content folder (`assets/`), from Google Fonts
  or anywhere else.
- `semi publish` validates the theme, uploads the font files and stores the
  generated theme CSS.
- The public site applies the theme at request time.
- The Studio: a Site tab with a Theme section (only that section for now),
  and the post preview uses the theme.
- The theme is the source of the text colour, accent and font for new
  diagrams; `diagram-style.yml` keeps only diagram-specific settings.

Not in (see `roadmap.md`, "More theme options"): a code font, a link colour
separate from the accent, the background of quotes and prompt blocks, font
sizes, the reading-column width, dark mode. Also not in: recolouring existing
diagrams (their colours are written into their own HTML; see section 5), and
the rest of the Site form (Studio slice 2).

## 1. What the author writes

```yaml
theme:
  fonts:
    heading:
      name: Fraunces
      files: [assets/fonts/fraunces.woff2, assets/fonts/fraunces-italic.woff2]
    body:
      name: Inter
      files: [assets/fonts/inter.woff2]
  colors:
    text: "#1a1a1a"
    background: "#fdfcfa"
    accent: "#2f6e57"
    muted: "#6b6b6b"
```

- Every key is optional. Anything left out falls back to today's look:
  Source Serif 4 for headings, Inter for body text, and the colours above.
  Those two fonts stay built into the site, so an empty or missing `theme`
  works and the site looks exactly as it does now.
- `heading` is used where the site uses `font-serif` today: the site title,
  post and page titles, subtitles, headings inside posts, post titles in the
  home list. `body` is used everywhere else, including post text.
- `colors` map to the existing tokens: `text` → `--color-ink`, `background`
  → `--color-paper`, `accent` → `--color-accent`, `muted` →
  `--color-muted`.
- A font has a `name` (the CSS family name) and one or more `files`. One
  variable font file can cover every weight; static fonts need a file per
  weight and style (regular, bold, italic...). The author never types weight
  or style: Semipress reads them from each file.
- Allowed font files: `.woff2`, `.woff`, `.ttf`, `.otf`, inside the content
  folder. If no bold file is given the browser synthesises bold; the Studio
  says so.
- Colours are `#rgb` or `#rrggbb` hex strings.
- Licences are the author's responsibility: a paid font must allow web
  embedding. The docs say so; the code does not check.

## 2. Publishing (CLI)

- `parseSiteYml` (`cli/src/sync/sync-site.ts`) validates `theme` before the
  hash and dry-run short-circuits, like `images`. A `ValidationError` names
  the field for: a value that isn't hex, an unknown key, a font with no
  `name` or no `files`, a file outside the content folder, missing, with
  another extension, or whose weight and style can't be read.
- A new module, `cli/src/theme.ts`, owns the theme:
  - `readFontFile(bytes)` returns `{ weight, style }`, where `weight` is a
    number or a range for variable fonts (from the `fvar` `wght` axis), read
    with a font-parsing library.
  - `themeCss(theme, fontUrl)` returns the CSS: the colour variables and one
    `@font-face` per file. `fontUrl(file)` maps a file to its URL, so the
    same function serves the public site (Storage URLs) and the Studio
    (local URLs).
  - Exported from the CLI package so the Studio can call it.
- Each font family is placed first in its stack, followed by the built-in
  font and then system fonts:
  `--font-serif: "Fraunces", var(--font-source-serif), Georgia, serif`. A font
  that fails to load falls back cleanly. `@font-face` uses
  `font-display: swap`.
- `syncSite` uploads each font file to the `site-assets` bucket under a
  hash-based name (`font-<hash8><ext>`), as it does for the logo, and stores
  the generated CSS in `site_setting.theme_css`.
- Font file bytes are part of the site's content hash, so replacing a font
  file republishes the theme.
- Migration `0007_site_setting_theme.sql` adds `theme_css text` (nullable;
  null means no theme).
- `semi schema` lists the `theme` fields.

## 3. The public site

- `getSiteSettings` returns `themeCss`.
- The root layout renders it as a `<style>` block after the site CSS, so its
  variables override the defaults in `globals.css`. The selector must win
  over Tailwind's `@theme` variables regardless of order: it is unlayered,
  and unlayered styles beat Tailwind's layered ones.
- With no theme, nothing is rendered.
- A theme change goes live with the normal page revalidation (currently
  within 5 minutes), like any other `site.yml` change.

Considered and rejected: building the theme at build time (every change
would need a redeploy), and a generated `theme.css` file in Storage (an extra
render-blocking request to another domain on a reader's first page, plus
cache-busting, for about 1 KB of CSS).

## 4. The Studio

- **Site tab.** The home page gets a Site tab next to Posts. For now it has
  one section, Theme:
  - four colour pickers, each with a hex text field;
  - for the heading and body fonts, a name field and a pick-list of font
    files in `assets/` (like image fields in slice 2), plus a line naming
    each file's weight and style, and a note when no bold file is chosen;
  - a live sample (a heading, a paragraph with a link, a quote) styled with
    the current, unsaved choices;
  - a warning when the text colour against the background has a contrast
    ratio below 4.5:1 (WCAG AA). It warns, never blocks. The CLI has no
    warnings channel yet, so this check lives only in the Studio.
- **Font files in the browser.** A Studio route serves font files from
  `assets/` (same token and path checks as `/api/diagram`), so the sample and
  the preview use the real fonts before anything is published.
- **Preview.** The post preview adds `themeCss(theme, localUrl)` to its
  shell, so it matches the live site. It reads `site.yml` when the editor
  loads; a theme saved in another tab shows up on the next load.
- **Saving.** Save goes through the line-level edit used for frontmatter.
  It works on top-level keys, so changing the theme rewrites the `theme:`
  block and leaves every other line of `site.yml` byte-for-byte unchanged.
  The same external-change check as posts applies (409 when the file changed
  on disk). Saving doesn't publish; Publish does, as for posts.

## 5. Diagrams

The diagram renderer only takes a screenshot; each diagram's colours are in
its own HTML. So:

- The theme sets the colours and font for **new** diagrams: the style brief
  that Make diagram will send to Claude uses the theme's text colour, accent,
  derived tints and body font. A tint is the colour mixed 25% with 75%
  white, which reproduces today's tints exactly (`#2f6e57` → `#cbdbd5`,
  `#c9892f` → `#f2e2cb`).
- `diagram-style.yml` keeps what only diagrams need: the second accent
  (`gold`), the diagram background (`cream`), `canvas` and `watermark`. It
  drops `ink`, `green` and `font`.
- Existing diagrams keep their colours until they are regenerated or edited.
- Make diagram is not built yet, so this work only documents the rule and
  updates `documentation.md`; the brief generator reads the theme when it
  is built.

## 6. Errors, security and testing

- Invalid theme values fail the publish with a message naming the field
  (section 2). A missing or unreadable font on the live site falls back to
  the built-in font.
- Font paths are resolved and checked to stay inside the content folder,
  in the CLI and in the Studio route.
- The theme CSS is generated from validated values only (hex colours, a
  quoted family name with quotes and backslashes rejected, Storage URLs), so
  `site.yml` can't inject arbitrary CSS into the site.
- Tests never touch a live database.
  - CLI unit tests: theme validation, `themeCss` output, the defaults when
    `theme` is missing, reading weight and style. Fixtures: two small
    open-licence fonts (a variable font and an italic) committed with their
    licence.
  - Studio unit tests: saving the `theme` block changes only those lines.
  - One Studio end-to-end test: pick an accent, the sample and the preview
    change, save, and `site.yml` differs only in the `theme` block.
  - The site's layout change is small; it's checked by hand against a local
    publish, since the web tests still depend on the live publication (see
    `roadmap.md`).
