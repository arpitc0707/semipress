-- 0003_site_setting.sql
-- Singleton row for site-wide content: hero copy, nav order, bio.
-- Pinned to id = 1 so there is never more than one row. The
-- feedback_reaction part of site.yml (Phase 5) is not covered here.
create table site_setting (
  id                int primary key default 1 check (id = 1),
  hero_headline     text not null,
  hero_subheadline  text not null,
  nav               jsonb not null default '[]',
  bio_md            text not null,
  bio_html          text not null,
  content_hash      text not null,
  updated_at        timestamptz not null default now()
);

alter table site_setting enable row level security;
create policy site_setting_read_all on site_setting for select using (true);
