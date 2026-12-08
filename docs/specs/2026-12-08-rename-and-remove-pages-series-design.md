# Rename and remove pages and series; one redirect table

Status: built. Date: 2026-12-08.

## Goal

Give pages and series what posts got in
`2026-12-08-rename-and-remove-posts-design.md`: renaming keeps the database
row and redirects the old address, and an item whose file is gone comes off
the site on publish. Replace `post_slug_redirect` with one `redirect` table
for every kind.

## 1. Schema: migration `0011_redirect.sql`

```sql
alter table page   add column source_path text unique;
alter table series add column source_path text unique;

create table redirect (
  old_path  text primary key,          -- "/p/old", "/about", "/series/old"
  post_id   uuid references post (id)   on delete cascade,
  page_id   uuid references page (id)   on delete cascade,
  series_id uuid references series (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint redirect_one_target check (num_nonnulls(post_id, page_id, series_id) = 1)
);
-- indexes on each foreign key; RLS: public read, service-role writes.

insert into redirect (old_path, post_id) select '/p/' || old_slug, post_id from post_slug_redirect;
drop table post_slug_redirect;
```

One foreign key per kind, not a polymorphic `kind + id` pair, so the database
enforces that each redirect points at a real row and cascades deletes. Keyed by
the old path: a post and a page can share a slug, and the path is what the
site receives. The planned `site.yml` redirects (a previous platform's URLs)
can join later with a `to_path` column and the check widened to one of four.
`source_path` starts empty for existing pages and series and is filled on the
next publish (they match by slug then).

The site isn't live and `post_slug_redirect` is empty, so this is one step
rather than expand/contract.

## 2. Publishing

Shared by posts, pages and series:

- **Matching**: by `source_path`, then slug, then `previous_slugs` (a new
  optional list in page frontmatter and series YAML, like posts). A slug owned
  by another row of the same kind is a validation error. A path or slug change
  counts as a change.
- **Redirects**: each `previous_slugs` entry, plus the slug a row had until
  now when the file stayed put (posts: only if published), becomes a redirect
  row with that kind's foreign key. Writing an item with slug `s` deletes any
  redirect whose `old_path` is the item's own path (`/p/s`, `/s` or
  `/series/s`). Redirects are only added otherwise.
- **Removal**: rows no file matched are `would-remove` / `removed`. Order:
  series, site, posts, post removal, pages, page removal, then series removal
  last (posts may have just moved off a series). A series still used by a post
  row stops publishing with a validation error naming the posts. An empty
  content folder with no posts, pages or series at all refuses (built: one
  check across kinds, not per kind, so deleting your only page still works).

`PublishItem.previousSlug` and the summary counts already cover all kinds.

## 3. Site

- `/p/<slug>`, `/<slug>` and `/series/<slug>`: when nothing is found, look up
  `redirect` by the requested path and `permanentRedirect` to the target's
  current address (posts only when published).

## 4. Studio

- **Pages**: saving a new slug renames `pages/<old>.md` to `pages/<new>.md`,
  adds the old slug to `previous_slugs`, commits ("Rename page: old → new")
  and opens the page at its new address; a banner says so before saving and
  Save refuses if the file exists. Pages get **Delete** (commits the deletion;
  the page stays on the site until the next publish).
- **Series**: saving a new slug renames `series/<old>.yml`, adds
  `previous_slugs`, and rewrites `series:` in every post that uses it, all in
  one commit ("Rename series: old → new"). Before writing, it checks every
  post can be parsed and the new file name is free; the banner lists the posts
  it will change. **Delete** works only when no post uses the series, and
  otherwise lists them.
- **New series from the post editor**: the Series field gets **New series…**,
  which creates `series/<slug>.yml` (title and slug) and selects it.
- Help text: the Slug fields of pages and series say that changing them
  renames the file and redirects the old address once published.

## 5. Tests and docs

DB tests (throwaway local Postgres, never the live project): page and series
rename keep ids and redirect, series rename with its posts, orphan page and
series removal, a series still in use refusing removal, the migration's check
constraint. Studio unit and e2e for rename, delete and New series. Update
`documentation.md` (publishing, Studio, migrations), `roadmap.md`, the CLI
skill.
