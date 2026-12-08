-- 0010_post_slug_redirect.sql
-- When a published post's slug changes, its old address redirects to it.
-- semi publish records the old slug here; the site's /p/<slug> route looks it
-- up when no post has that slug. Keyed by post id, not by the new slug, so a
-- post renamed twice sends both old addresses straight to its current one.
-- Deleting a post deletes its redirects, so its old addresses stop working.
create table post_slug_redirect (
  old_slug   text primary key,
  post_id    uuid not null references post (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index post_slug_redirect_post_id on post_slug_redirect (post_id);

-- Public read, like post; only semi publish (service role) writes.
alter table post_slug_redirect enable row level security;
create policy post_slug_redirect_read_all on post_slug_redirect for select using (true);
