-- 0011_redirect.sql
-- One redirect table for every kind of content, replacing post_slug_redirect
-- (0010). When a post, page or series changes its slug, semi publish records
-- the old address here; the site looks it up when nothing else matches.
--
-- One foreign key per kind instead of a polymorphic "kind + id" pair, so the
-- database guarantees each redirect points at a real row and deleting the row
-- deletes its redirects. Keyed by the old path, because a post and a page can
-- share a slug (/p/about and /about) and the path is what the site receives.
-- Redirects for a previous platform's URLs (planned in site.yml) can join
-- later with a to_path column and the check widened to one of four.

-- Pages and series find their row by file, as posts do. Filled on the next
-- publish, which matches existing rows by slug until then.
alter table page   add column source_path text unique;
alter table series add column source_path text unique;

create table redirect (
  old_path   text primary key,
  post_id    uuid references post (id)   on delete cascade,
  page_id    uuid references page (id)   on delete cascade,
  series_id  uuid references series (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint redirect_old_path_shape check (old_path like '/%'),
  constraint redirect_one_target check (num_nonnulls(post_id, page_id, series_id) = 1)
);

create index redirect_post_id   on redirect (post_id);
create index redirect_page_id   on redirect (page_id);
create index redirect_series_id on redirect (series_id);

-- Public read, like the content it points at; only semi publish writes.
alter table redirect enable row level security;
create policy redirect_read_all on redirect for select using (true);

-- Carry over anything 0010 recorded, then retire it. The site isn't live and
-- the table is new, so this is one step rather than expand/contract.
insert into redirect (old_path, post_id)
select '/p/' || old_slug, post_id from post_slug_redirect;
drop table post_slug_redirect;
