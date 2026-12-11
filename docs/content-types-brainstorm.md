# Content types brainstorm

Status: parked, 2026-12-11. A thinking document, not a spec. Nothing here is
built or planned for now; series stays as it is. Come back to it when books
are next.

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
