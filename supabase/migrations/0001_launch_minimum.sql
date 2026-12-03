-- 0001_launch_minimum.sql
-- Launch-minimum content schema for semipress: just enough to get Part 1 live.
-- Tables: series, post, diagram, post_diagram, page.
-- Everything else (comments, topics, site config, links, sponsors,
-- testimonials, profile/auth) is deferred to later migrations.

-- ---------------------------------------------------------------------------
-- series: a named collection of posts (e.g. Database Design 101)
-- ---------------------------------------------------------------------------
create table series (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,
  title          text not null,
  blurb          text,
  cover_asset_id text
);

-- ---------------------------------------------------------------------------
-- post: one article. Optionally belongs to one series.
-- ---------------------------------------------------------------------------
create table post (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique,
  title            text not null,
  subtitle         text,
  level            text,
  description      text,
  summary          text,
  answers          jsonb,
  faq              jsonb,

  -- A series can't be deleted while posts still belong to it.
  series_id        uuid references series (id) on delete restrict,
  series_order     int,

  status           text not null default 'draft',
  publish_at       timestamptz,
  published_at     timestamptz,

  source_path      text not null unique,
  body_md          text not null,
  body_html        text not null,
  content_hash     text not null,

  comments_enabled boolean not null default true,
  email            boolean not null default false,

  -- series_id and series_order are set together or not at all.
  constraint post_series_order_pairing
    check ((series_id is null) = (series_order is null)),

  -- No two posts share a part number within a series. Deferred to the end of
  -- the transaction so semi publish can swap two parts' order in one sync.
  constraint post_series_order_unique
    unique (series_id, series_order) deferrable initially deferred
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

-- ---------------------------------------------------------------------------
-- Delete rule: a diagram used in more than one post can't be deleted.
-- A diagram used in zero or one post can be. Removing the reference from that
-- post's body_md is semi publish's job, since the database can't edit markdown.
-- ---------------------------------------------------------------------------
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
  comments_enabled boolean not null default false
);
