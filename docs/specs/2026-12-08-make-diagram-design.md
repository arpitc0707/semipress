# Make diagram

Status: built. Date: 2026-12-08.

## Goal

Turn a passage of a post into a diagram without leaving the Studio. Select
text, get a diagram in the publication's house style from Claude Code running
on the author's machine (their own Claude plan, no API key), refine it with
follow-up prompts, and save it into `diagrams/<topic>/` with a `::diagram`
line in the post.

This replaces the "Diagram authoring workflow" plan in `documentation.md`,
which predates the Studio: it assumed a Tiptap editor and flat SVG output.

## Scope

In: Make diagram from a selection in the Markdown editor; Refine diagram on
an existing `::diagram` line; two formats; versions while the dialog is open;
a published-look preview; Open in Claude Design fallback.

Not in: versions on disk (Git keeps history after Save), the Tiptap editor,
publish-time style warnings, custom font files in diagrams (a theme font is
loaded from Google Fonts; other fonts fall back).

## 1. Starting it

In the Write tab the editor's top bar gets a button:

- **Make diagram** when text is selected in the post body (disabled
  otherwise, with a tooltip saying to select text);
- **Refine diagram** when the cursor is on a `::diagram{...}` line, starting
  from that file.

## 2. Formats

- **Diagram** (default): an HTML page with one fixed-size root `<div>` canvas,
  1600 px wide in 16:9, 4:3 or 1:1, holding absolutely positioned boxes and
  text. Claude returns the whole HTML.
- **Entity relationship diagram**: Claude returns mermaid `erDiagram` source
  only. The Studio wraps it in a small page (`<div id="erd">`, mermaid from a
  CDN, theme colours and font as mermaid theme variables, and a
  `<!-- semipress:erd -->` marker) that the renderer already crops to the
  SVG. Built detail: the page waits for the font before mermaid measures text
  (or labels clip), and maps mermaid 11's built-in ER colours, which ignore
  the theme variables, to the house colours after drawing.

## 3. The prompt

Built by the Studio and run with `claude -p --output-format json
--json-schema ... --no-session-persistence --tools ""`, the same way as
Suggest metadata (the shared runner moves to `lib/claude.ts`). Claude can only
answer; the Studio writes files. Contents:

- the selected text, and any instructions the author typed;
- the post's title and Markdown body, for context;
- the style brief: font, text colour and accent from `site.yml`'s `theme`
  (defaults when absent); background, second accent and canvas from
  `diagram-style.yml`; tints as 25% colour, 75% white; the content folder's
  house rules (flat, no gradients or shadows, simple boxes and cards,
  separate absolutely positioned elements, one hue varied in shade for 3+
  groups);
- the watermark rule: "Leave the bottom-right 20% × 15% of the canvas empty;
  the publishing step adds the site's watermark there. Don't draw a
  watermark, logo or site name yourself";
- when refining: the current version and the change requested.

Answer schema: `{ name, alt, caption, content }`. `name` is a file name
suggestion (lowercase, digits, underscores or hyphens); `content` is the HTML
(Diagram) or the mermaid source (ERD).

Checks on the answer: a Diagram must be an HTML document whose body holds a
root `<div>` with a fixed pixel width; an ERD must start with `erDiagram`.
Otherwise: "Claude's answer wasn't a usable diagram. Try again."

## 4. The dialog

- Format, optional instructions, and the topic folder: a list of existing
  `diagrams/<topic>/` folders defaulting to the one this post's diagrams use
  most, or a new name.
- **Generate** shows a spinner with Cancel. A run takes from about 30 seconds
  to a couple of minutes and uses some of the author's plan.
- Each result is a version (v1, v2, …) the author can switch between while
  the dialog is open. Closing the dialog drops unsaved versions (with a
  confirmation).
- **Change…**: a follow-up instruction, run against the shown version.
- Preview: the diagram live in a sandboxed frame, and **Preview as published**,
  which renders it through the real pipeline (crop, watermark) to a PNG.
- File name, alt text and caption are filled from the answer and editable.
- **Open in Claude Design** copies the prompt and style brief for a manual
  export.

## 5. Saving

- **New diagram:** writes `diagrams/<topic>/<name>.html`, refusing to
  overwrite an existing file, and inserts
  `::diagram{src="..." alt="..." caption="..."}` on its own line after the
  paragraph holding the end of the selection. The post isn't saved; the
  author saves it as usual.
- **Refine:** overwrites the same file (diagram paths are permanent) and
  updates that line's alt and caption.
- The diagram file is committed when the post is published, like any
  diagram.

## 6. Errors

- Claude Code missing: the Suggest metadata message.
- Over 3 minutes: stopped, "took too long".
- Unusable answer: as above.
- Topic or file name invalid, or file exists: a message before writing.

## 7. Tests

Unit: prompt and style brief, answer checks, ERD wrapping and extraction,
default topic, where the `::diagram` line goes, save and overwrite rules.
e2e with a fake `claude` (`STUDIO_CLAUDE_BIN`), never the real one: select,
generate, refine to v2, save, and see the line and the file.

## 8. Docs

Rewrite `documentation.md`'s "Diagram authoring workflow" to what is built;
update `roadmap.md` and `CLAUDE.md`'s diagram-from-selection line.
