# Content types brainstorm

Status: parked, 2026-12-11. A thinking document, not a spec. Nothing here is
built or planned for now; series stays as it is. Come back to it when books
are next. The extension API is experimental in the meantime (see the end).

## Where we landed

- **Pre-built content types, not custom ones.** The primary audience (writers
  moving off Substack) doesn't need to define their own types, and most need
  no configuration at all. Developers who want a new type can self-host and
  change the code.
- **Series is the first pre-built type.** It is the most common way to group
  posts, which is why it came first. It stays exactly as it is.
- **Books are next.** The second most useful type, and one Substack writers
  keep asking for. A book can also serve a documentation site (below).
- **Topics are low priority.** Substack has had them for years and few
  authors use them.
- **Renaming "series" is shelved.** The idea was explored (below); no change
  for now.
- **Open: how types are built.** Inside the core, or as extensions on a new
  "content kind" seam (see the section on extensions below). Both keep
  "out of the box" for writers. Either way the seam comes first, and it is
  not built before the public launch (see the end).

## How the discussion started: renaming "series"

Someone might call it a collection, or want to publish a book with chapters.
The word "series" shouldn't be hardcoded for people who adopt Semipress.

"Series" appears at four levels, and each is a separate decision:

| Level | Examples | Who sees it |
|---|---|---|
| 1. Words on screen | Site: "In this series", "Part 1 of 2". Studio: the Series tab, "New series", empty states, the publish dialog | Readers and the author |
| 2. The web address | `/series/<slug>`, and `series` as a reserved slug | Readers, search engines, shared links |
| 3. Files and frontmatter | the `series/*.yml` folder; `series:` and `series_order:` in a post; `::series-list` | The author (and Claude) editing files |
| 4. Code and database | the `series` table, its columns, function names | Developers |

The direction considered: make levels 1 and 2 configurable and keep 3 and 4 as
"series". Letting an author write `book: my-book` instead of `series: my-book`
means aliases in the parser, the Studio and the docs, and tools that follow
the documented names start guessing.

A sketch of the setting (not built):

```yaml
terms:
  series:
    singular: Collection     # default "Series"
    plural: Collections
    part: Chapter            # "Chapter 3 of 12"; default "Part"
    path: collections        # /collections/<slug>; default "series"
    previous_paths: [series] # old prefixes that redirect
```

- Words and address are independent: renaming the words never moves URLs.
- Changing `path` needs: reserved-slug checks, old `/series/...` links
  redirecting (otherwise they fall through to the previous-site fallback and
  land on Substack), and every place that builds a series address using the
  prefix (post links, sitemap, `llms.txt`, Markdown export, canonical and
  link-preview URLs, redirect targets, the Studio's publish dialog).
- Read the terms in their own small query, so the site keeps working before the
  migration is applied (the lesson from the email settings).
- Write interface sentences so only the noun changes ("In this {singular}").
  This is also a first step towards translating the interface.

## Top-level addresses for series

`/modeling-data` instead of `/series/modeling-data`.

For: shorter, easier to say, brand-like; no "series" word in the address to
configure or translate; search engines don't care about prefixes.

Against: series share one namespace with pages and reserved slugs (the sync
must refuse clashes); renames get riskier when a new name can collide with a
page created later; the address says nothing about what's there (harder to
group analytics); series must be checked before the previous-site fallback, so
a deleted series with no redirect would send readers to Substack; and posts
must not nest under the series (`/modeling-data/part-1`), or moving a post
changes its address. A prefix is the safer default; top level could be an
option with collision checks.

## Grouping versus owning

The deeper distinction is not the name but the relationship.

| | Series (grouping) | Book (owning) |
|---|---|---|
| Does the item stand alone? | Yes. Membership is extra information | No. A chapter only makes sense inside its book |
| Address | `/p/<slug>`, stable if the post leaves the series | `/<book>/<chapter>`: nesting is fine because chapters don't move |
| Shows on the home page, feed, topics | Yes | Probably not; you enter through the book |
| Order | Optional (`series_order`) | Built in: chapter numbers, table of contents, next and previous |
| Landing page | A list of parts | A cover, a table of contents, "start reading" |

Three ways to support books:
1. Two built-in shapes (series and book), each with its own words and address.
   Covers most real publications; a third shape means more core code.
2. Configurable collection types in `site.yml`, each grouping or owning. The
   most general, and the most design work; the risk is building a framework
   for one book.
3. A book as an extension. Weaker: chapters would miss the core's editor,
   stable block ids, diagrams, newsletter copy and search previews.

Whichever, chapters should reuse the post machinery: Markdown with
frontmatter, directives and diagrams. A possible layout:
`books/<book>/book.yml` plus `books/<book>/chapters/*.md`, with chapters as
rows in the `post` table marked as belonging to a book and kept off the home
page and feed, so comments, block ids, Suggest metadata and the newsletter
copy work for chapters without new code.

Questions that shape books: serial (chapter by chapter, each emailed) or
published whole; free or members-only (see the roadmap's note on members-only
content); and whether one publication runs series and books together.

## A documentation site is probably several books

Documentation for the core and for each package is several ordered sets of
pages. Each set owns its pages, with a sidebar of pages in order, next and
previous links, and its own address (`/docs/core/...`). That is the book
shape. If the book type has configurable words and address (Manual and Page
instead of Book and Chapter), several books cover a docs site, and custom
types are unnecessary for it.

Open: a docs site often wants nested sections (core, guides, install). A flat
ordered list of pages per book doesn't give that. Revisit with a real docs
site to build.

## Custom (author-defined) types: explored, not planned

If an author could define their own types, each type would set:

| Setting | Series today | Other examples |
|---|---|---|
| Name (singular, plural) | Series | Collection, Guide, Track |
| Address prefix | `/series/` | `/collections/` |
| Ordered? | Yes: "Part 2 of 5", previous and next | A collection may be a plain list |
| Items per post | One series | One collection, or several |
| Part word | Part | Chapter, Lesson |

A post could then sit in one series and one collection. The cost shows in the
decisions below. Not planned, because the primary audience won't define types.

- **Frontmatter and folders.** Each type needs its own key (`series:`,
  `collection:`) and folder. A type id can't clash with core fields (`title`,
  `slug`, `status`) or core folders (`posts`, `pages`, `assets`, `diagrams`,
  `drafts`).
- **Where order lives.** `series_order` doesn't generalise to two ordered
  types. Either a per-type number in the post (`series: {slug: x, order: 2}`),
  or an ordered list of posts in the collection's own file. A list in the file
  makes reordering easy in the Studio and suits books, but changes how series
  work today.
- **One item per type, or many?** A series is one per post. Curated
  collections can hold a post in many. One keeps the data close to today;
  many needs a join table and more Studio UI.
- **The post page.** The header says "Series title | Part 1 of 2" today. With
  two memberships, show both or only the ordered one; the sidebar gets one
  "In this ..." block per type.
- **Studio.** One tab per type, or a Collections area; one dropdown per type
  in the post editor.
- **Addresses.** Each type has a prefix, and prefixes must not clash with each
  other, pages or reserved slugs. `/series` has no index page today (a
  roadmap item), and every type would want one.
- **Database.** The `series` table gains a type column, and membership moves
  to a join table; a migration backfills existing rows as type `series`.
- **Topics fit the model.** A topic is an unordered type that lets a post sit
  in many items. Not a priority.

## Content types as extensions

The extensions platform (`docs/specs/2026-12-10-extensions-platform-design.md`)
already moves comments, testimonials, sponsorships and paid video out of the
core. Could books, and other types, be extensions too? It would keep the core
small and let others build types without forking. It only works if the core
gives an extension what the core's own types get. Compared with what a book
needs:

| A book needs | Extensions today |
|---|---|
| Its own content folder, synced, with its own tables | built |
| Nested addresses like `/<book>/<chapter>` | designed (§14b top-level route prefixes), not built |
| Chapters rendered with the site's reading layout | missing: extension pages sit in the site layout but can't reuse the post page's components |
| The Markdown pipeline: stable block ids, directives, diagrams | missing: it lives in the core's sync; extensions only get hashing and orphan-removal helpers |
| The Studio's own editor: Markdown editing, Make diagram, Suggest metadata | missing: a panel is a sandboxed iframe with a file API, so it would have to ship its own editor |
| Chapters in the sitemap, feed, `llms.txt`, link previews and newsletter copy | missing: those read the core's own tables |
| Comments on chapters | comments are planned as an extension and need the block ids above |

The missing piece is a **content kind** seam. An extension registers a kind of
document, and the core then treats its files like posts: the same parse and
block-id pipeline, the same editor in the Studio, and the same entries in the
sitemap, feed and newsletter copy. The Studio editor and the pipeline are the
heavy parts; after that a book is mostly its tables, its table of contents and
its landing page. Without the seam, a book extension is a second-class copy:
no editor, no diagrams, no block ids for comments.

Two ways to get there:
1. **Design the seam with books as its driver,** then build books as the first
   extension on it. More work up front; later extension authors get a stable
   API. The extensions spec worked this way (each seam built with the first
   extension that needs it).
2. **Build books in the core behind a clean module boundary** and extract it
   later. Faster to ship, but pulling a schema, an editor and routes out
   afterwards is painful.

Option 1 is the safer design. Either way the content kind seam is the common
prerequisite, so it is worth designing before any type that isn't series.

**Extension does not mean the writer assembles plugins.** The aim is a first-class
experience with nothing to configure. First-party types would be installed and
enabled by default; a writer never runs `semi extension add` or sees the
mechanism. The WordPress experience (many unrelated plugins, conflicts,
abandoned code, slow pages) comes from anyone installing anything. Mitigations
here: a small, versioned API (`api: 1`) with contract tests, install at build
time, one purpose per extension, and first-party types maintained with the
core. Where a given type ships (in the public repo, or as a separate package)
is a separate decision from how it is built, and can be made later.

## The seam covers every type, series included

The seam is not only for new types. The aim is one mechanism that every type
goes through, with the core's own types as its first registrations. It
registers two kinds of thing:

| Kind | Examples | What the seam gives it |
|---|---|---|
| Document | post, page, chapter | the parse and block-id pipeline, the Studio editor, sitemap, feed and newsletter copy |
| Collection | series (groups posts that stand alone), book (owns its chapters) | its own folder and file, an address, a landing page, membership and order, a Studio list and editor |

Two separate questions follow:
- **Can the seam describe series?** It must. If it can't, it is probably too
  narrow, so series is a second design check next to books.
- **Do we move the working series code onto it?** Not as part of designing the
  seam. It is a refactor of tested code with no visible change for anyone. Move
  posts, pages and series over later, once books has proven the seam, and only
  if it is worth it.

What is hardcoded to the three core kinds today, and would become a
registration the seam reads: the redirect table (one foreign key per kind), the
reserved slugs, the address built for each kind (`/p/`, `/series/`,
`cli/src/sync/identity.ts`), the sitemap source, and the Studio's lists and the
publish dialog's groups. The redirect table may not need to change: a kind
could look up its own old addresses in its own tables. Not verified.

## Not before the public launch

Decided 2026-12-11: the seam is not built before the public launch.
- No driver yet: the seam should be shaped by building books, as the extensions
  platform was shaped by checkout, not designed in the abstract.
- Launch doesn't need it: writers moving off Substack need the site, the
  Studio, publishing, email and the waitlist. Books is a later feature.
- It is large, well beyond email sending, and the Studio editor is the heaviest
  part.
- Changing the schema is cheapest before others have installs, but adding a
  type only adds folders and frontmatter keys, so existing content files are
  unaffected; `semi migrate` covers later schema changes; and the extension
  API is versioned, so the seam can arrive as API version 2.

What would change this: books or a docs site becoming a headline feature of
the launch, or a hosted version that needs the seam on day one.

Cheap hedges until then:
1. Don't add new places in the code that switch on post, page or series. Where
   a kind needs new behaviour, route it through the existing per-kind spots.
2. Have `semi migrate` before launch, so later schema changes don't strand
   early installs.
3. The extension API is experimental. This is stated in `documentation.md`
   (Extensions) and in the `@semipress/extension-api` package description. A
   change that breaks existing extensions ships as a new API version.
4. Start from this document when books come up, and brainstorm properly first.
