-- 0001_initial_schema.sql
-- The Semipress schema. Squashed on 2026-12-11, before the first release, from
-- the first seventeen migrations; a database built from those matches this file
-- exactly (checked by comparing every column, constraint, index, policy,
-- trigger and function). From here on migrations are only ever added, never
-- edited once applied.
--
-- Tables: series, post, diagram, post_diagram, page (the content), site_setting
-- (site.yml), redirect (old addresses), extension_setting (extensions' settings
-- from site.yml). The CLI is the only writer (the service role key bypasses row
-- level security); the policies below let the public site read with the anon key.

-- ---------------------------------------------------------------------------
-- series: a named collection of posts
-- ---------------------------------------------------------------------------
create table series (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,
  title          text not null,
  blurb          text,
  cover_asset_id text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- The file the series comes from, so a rename is recognised as the same
  -- series. Filled by semi publish.
  source_path    text unique
);

-- ---------------------------------------------------------------------------
-- post: one article. Optionally belongs to one series.
-- ---------------------------------------------------------------------------
create table post (
  id                  uuid primary key default gen_random_uuid(),
  slug                text not null unique,
  title               text not null,
  subtitle            text,
  level               text,
  description         text,
  summary             text,
  answers             jsonb,
  faq                 jsonb,

  -- A series can't be deleted while posts still belong to it.
  series_id           uuid references series (id) on delete restrict,
  series_order        int,

  status              text not null default 'draft',
  publish_at          timestamptz,
  -- The date the site shows and orders by: publish_at from the frontmatter
  -- when set, otherwise when the post was first published.
  published_at        timestamptz,

  source_path         text not null unique,
  body_md             text not null,
  body_html           text not null,
  content_hash        text not null,

  comments_enabled    boolean not null default true,
  email               boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  -- The real moment the post first went live, so clearing publish_at brings
  -- the date back.
  first_published_at   timestamptz,

  -- series_id and series_order are set together or not at all.
  constraint post_series_order_pairing
    check ((series_id is null) = (series_order is null)),

  -- No two posts share a part number within a series. Deferred to the end of
  -- the transaction so semi publish can swap two parts' order in one sync.
  constraint post_series_order_unique
    unique (series_id, series_order) deferrable initially deferred,

  constraint post_level_check
    check (level in ('beginner', 'intermediate', 'advanced')),
  constraint post_status_check
    check (status in ('draft', 'scheduled', 'published'))
);

-- ---------------------------------------------------------------------------
-- diagram: a rendered diagram, shared across any number of posts.
-- Identity is source_path, which is set once and never changes. All diagrams
-- live in the master diagrams/ folder, inside a topic subfolder
-- (e.g. diagrams/schema-design/composite-key.mmd), never in a post's folder.
-- ---------------------------------------------------------------------------
create table diagram (
  id           uuid primary key default gen_random_uuid(),
  source_path  text not null unique,
  png_url      text not null,
  width        int  not null check (width  > 0),
  height       int  not null check (height > 0),
  content_hash text not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  -- Must be diagrams/<topic>/<file>, exactly one subfolder deep.
  constraint diagram_source_path_in_topic_folder
    check (source_path ~ '^diagrams/[^/]+/[^/]+$')
);

-- ---------------------------------------------------------------------------
-- post_diagram: which posts use which diagrams (many-to-many).
-- ---------------------------------------------------------------------------
create table post_diagram (
  -- Deleting a post removes only its links; the diagrams stay.
  post_id    uuid not null references post (id)    on delete cascade,
  -- Deleting a diagram removes its link (only reachable when it has at most
  -- one, see the trigger below).
  diagram_id uuid not null references diagram (id) on delete cascade,
  primary key (post_id, diagram_id)
);

-- The primary key already serves lookups by post_id; this one serves
-- "which posts use this diagram?"
create index post_diagram_diagram_id_idx on post_diagram (diagram_id);

-- Delete rule: a diagram used in more than one post can't be deleted. A
-- diagram used in zero or one post can be. Removing the reference from that
-- post's body_md is semi publish's job, since the database can't edit markdown.
create function block_shared_diagram_delete() returns trigger
language plpgsql as $$
declare
  usage_count int;
begin
  select count(*) into usage_count
  from post_diagram
  where diagram_id = old.id;

  if usage_count > 1 then
    raise exception
      'Diagram % is used in % posts and can''t be deleted. Remove it from all but one post first.',
      old.source_path, usage_count
      using errcode = 'restrict_violation';
  end if;

  return old;
end;
$$;

-- BEFORE DELETE runs before the foreign key cascade, so the links are still
-- there to count.
create trigger diagram_block_shared_delete
  before delete on diagram
  for each row execute function block_shared_diagram_delete();

-- ---------------------------------------------------------------------------
-- page: standalone page (About, policies). No relationships.
-- ---------------------------------------------------------------------------
create table page (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique,
  title            text not null,
  description      text,
  body_md          text not null,
  body_html        text not null,
  content_hash     text not null,
  comments_enabled boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- The file the page comes from, so a rename is recognised as the same page.
  source_path      text unique
);

-- ---------------------------------------------------------------------------
-- site_setting: site-wide content from site.yml. A singleton, pinned to
-- id = 1 so there is never more than one row. Every column that is nullable
-- falls back to a neutral default in the site, never to another publication's
-- branding.
-- ---------------------------------------------------------------------------
create table site_setting (
  id                int primary key default 1 check (id = 1),
  hero_headline     text not null,
  hero_subheadline  text not null,
  nav               jsonb not null default '[]',
  content_hash      text not null,
  updated_at        timestamptz not null default now(),
  -- A short, stable name for the navbar and <title>; hero_headline is free to
  -- be longer, editorial copy.
  site_title        text not null default '',
  -- { copyright?: string, links?: [{ label, href }] }
  footer            jsonb not null default '{}'::jsonb,
  description       text,
  author            text,
  home_label        text,
  subscribe_url     text,
  empty_state       text,
  logo_url          text,
  icon_url          text,
  favicon_url       text,
  -- The theme from site.yml as ready-made CSS (colour and font variables plus
  -- @font-face rules). Null means no theme: the site keeps its built-in look.
  theme_css         text,
  creator_bio_md    text not null default '',
  creator_bio_html  text not null default '',
  -- The previous home (for example a Substack address): old links to posts
  -- that aren't on this site are sent there.
  previous_site_url text,
  -- The site's public address, for absolute links in the sitemap, robots.txt,
  -- the feed and social previews.
  site_url          text,
  -- The image shown when a link to the site is shared.
  social_image_url  text,
  -- The sender of the emails the site sends, and the theme's font names and
  -- colours with defaults filled in, for the email layout.
  email_from        text,
  email_reply_to    text,
  theme_values      jsonb
);

-- ---------------------------------------------------------------------------
-- redirect: one table for the old addresses of posts, pages and series.
-- One foreign key per kind instead of a polymorphic "kind + id" pair, so the
-- database guarantees each redirect points at a real row and deleting the row
-- deletes its redirects. Keyed by the old path, because a post and a page can
-- share a slug (/p/about and /about) and the path is what the site receives.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- extension_setting: the settings of each extension that site.yml turns on,
-- synced by semi publish. Readable by anyone: settings are not secret. Secrets
-- live only in the web host's environment.
-- ---------------------------------------------------------------------------
create table extension_setting (
  extension_id text primary key,
  settings     jsonb,
  content_hash text not null,
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- row level security: public read, service role (the CLI) writes
-- ---------------------------------------------------------------------------
alter table series enable row level security;
create policy series_read_all on series for select using (true);

alter table post enable row level security;
create policy post_read_published on post for select using (status = 'published');

alter table diagram enable row level security;
create policy diagram_read_all on diagram for select using (true);

alter table post_diagram enable row level security;
create policy post_diagram_read_all on post_diagram for select using (true);

alter table page enable row level security;
create policy page_read_all on page for select using (true);

alter table site_setting enable row level security;
create policy site_setting_read_all on site_setting for select using (true);

alter table redirect enable row level security;
create policy redirect_read_all on redirect for select using (true);

alter table extension_setting enable row level security;
create policy extension_setting_read_all on extension_setting for select using (true);

-- ---------------------------------------------------------------------------
-- Storage buckets the CLI uploads to. Both are public (images are served
-- straight to readers). `on conflict do nothing` keeps this safe on projects
-- where a bucket was created by hand earlier.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('diagrams', 'diagrams', true), ('site-assets', 'site-assets', true)
on conflict (id) do nothing;
