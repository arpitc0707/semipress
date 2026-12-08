# Rename and remove posts

Status: built. Date: 2026-12-08.

## Goal

Change a post's slug, or delete a post, without leaving the database out of
step with the files. Today publishing never deletes rows, so a deleted post or
an old slug stays in the database, and the Studio refuses to delete published
posts. Changing only a post's slug also fails to publish: the sync finds rows
by slug, inserts a second row for the same file and hits `post.source_path`'s
unique constraint.

## Scope

In: posts. Publishing matches a renamed post to its existing row, removes rows
whose file is gone, and records a redirect from a published post's old slug.
The Studio renames a post's folder when its slug changes and can delete
published posts.

Not in: pages and series (the roadmap's "delete pages or series" item), the
`redirects` list in `site.yml` for a previous platform's URLs, and cleaning up
diagrams no post uses.

## 1. Publishing (`cli/src/sync/sync-post.ts`)

**Matching.** For each post file, find its row by `source_path` first, then
by `slug`, then by any slug in the post's new optional `previous_slugs` list.

(Changed while building: the Studio's rename on save changes the slug and the
folder at once, which file-then-slug matching can't link. The Studio now
records the old slug in `previous_slugs`, and publishing matches through it.)

- Found by `source_path` with a different slug: the post's slug changed.
  Update the row's slug in place, keeping its id.
- Found by `slug` with a different `source_path`: the folder was renamed.
  Update `source_path` in place.
- A path or slug change counts as a change even when `content_hash` is the
  same, so the item is listed as "would sync".
- The new slug belongs to a different row: stop with a `ValidationError`
  naming both posts ("slug x is already used by posts/y/post.md").
- Neither matches: insert, as today.

The upsert becomes an update by id when a row was found, and an insert
otherwise.

**Removing.** After all post files are processed, any `post` row that no file
matched is orphaned.

- Dry run: listed with action `would-remove`.
- Publish: the row is deleted (`post_diagram` links cascade; diagrams and their
  PNGs stay, since other posts may use them). Action `removed`.
- Guard: if the content folder has no post files but the table has rows,
  publishing stops with an error instead of removing every post (catches a
  wrong `--content-dir`).
- CLI output prints `post: <slug> (would remove)` / `(removed)`, and the
  summary counts removals.
- A renamed post's result item carries `previousSlug`, so the CLI prints
  `post: new (would sync, was old)` and the Studio can show the rename.

**Redirects.** New table, migration `0010_post_slug_redirect.sql`:

```sql
create table post_slug_redirect (
  old_slug text primary key,
  post_id  uuid not null references post (id) on delete cascade
);
```

RLS: public read, like `post`; writes only through the service role.

- Every slug in `previous_slugs` gets a redirect to the post, and so does the
  slug a published post had until now when the file stayed put (a rename made
  outside the Studio). Redirects are only added, never pruned from the list.
- Whenever a post is written with slug `s`, delete any redirect whose
  `old_slug` is `s` (a new post took the address, or a post was renamed back).
- A deleted post's redirects go with it (cascade), so its old addresses 404.
- Redirects point at the post id, not a slug, so renaming twice sends both old
  addresses straight to the current one.

Limitation: changing the slug and renaming the folder by hand before one
publish, without adding the old slug to `previous_slugs`, matches nothing, so
it becomes a new post plus a removal, with no redirect. The docs say so.

## 2. Site (`web/app/p/[slug]/page.tsx`)

When no published post has the slug, look it up in `post_slug_redirect`
joined to `post`; if the target is published, `permanentRedirect` (308) to
`/p/<current slug>`. Otherwise `notFound()` as today.

## 3. Studio

**Rename on save.** Saving a post whose slug differs from its folder name:

1. checks `posts/<new>/` doesn't exist (409 "A folder named x already exists"
   before anything is written);
2. for a published or scheduled post, adds the old slug to `previous_slugs`
   (renaming back to an old slug takes it off);
3. writes the file, renames `posts/<old>/` to `posts/<new>/`, and commits
   both paths ("Rename post: old → new"), like Delete does;
4. returns the new folder; the editor replaces its URL with
   `/posts/<new>`.

A folder that was already out of step keeps the mismatch warning, now with a
**Rename folder** button that renames and commits without other edits.

**Help text in the UI.**

- Under the Slug field: "The post's address, /p/<slug>. Changing it renames
  the post's folder when you save. Once the post is published, the old
  address redirects to the new one."
- Publish preview: renamed posts show as `old-slug → new-slug` with "the old
  address will redirect"; orphaned posts are listed under **Will be removed
  from the site**.
- Delete confirmation for a published or scheduled post: "It stays on the site
  until you publish; publishing then removes it and its old addresses stop
  working." Delete no longer refuses these.

## 4. Tests

- CLI (throwaway DB, as the other DB-gated tests): slug change keeps the id
  and records a redirect; folder change keeps the id; a deleted file is
  removed with its redirects; a slug taken by another post is an error; a new
  post taking an old slug removes that redirect; an empty content folder
  refuses to remove.
- Web: unit test for the redirect lookup.
- Studio unit: rename on save, refused when the folder exists, commit
  contents. e2e: change a slug, see the new URL and the publish preview
  wording; delete a published post and see it under "Will be removed".

## 5. Docs

`documentation.md` (publishing, the Studio, migrations list) and `roadmap.md`
(mark "Rename a post's folder" and "Remove a post from the site" done; note
the hand-rename limitation and that pages and series are still to do).
