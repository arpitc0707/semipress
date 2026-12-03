-- 0002_rls_and_metadata.sql
-- Adds audit timestamps, enum-value guards, and RLS read policies on top of
-- the launch-minimum schema (0001). The CLI remains the only writer (the
-- service role key bypasses RLS); these policies protect anon/authenticated
-- reads once the public site queries these tables directly.

-- ---------------------------------------------------------------------------
-- timestamps: audit columns on every content table
-- ---------------------------------------------------------------------------
alter table series  add column created_at timestamptz not null default now();
alter table series  add column updated_at timestamptz not null default now();
alter table post    add column created_at timestamptz not null default now();
alter table post    add column updated_at timestamptz not null default now();
alter table diagram add column created_at timestamptz not null default now();
alter table diagram add column updated_at timestamptz not null default now();
alter table page    add column created_at timestamptz not null default now();
alter table page    add column updated_at timestamptz not null default now();

-- ---------------------------------------------------------------------------
-- enum guards: allowed values for post.level and post.status
-- ---------------------------------------------------------------------------
alter table post add constraint post_level_check
  check (level in ('beginner', 'intermediate', 'advanced'));
alter table post add constraint post_status_check
  check (status in ('draft', 'scheduled', 'published'));

-- ---------------------------------------------------------------------------
-- row level security: public read, service role (sync CLI) writes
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
