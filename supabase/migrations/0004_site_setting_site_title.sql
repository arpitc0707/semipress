-- 0004_site_setting_site_title.sql
-- Adds a site title distinct from the homepage hero headline — the
-- navbar wordmark and <title> tag need a short, stable name, while
-- hero_headline is free to be a longer, more editorial piece of copy.
alter table site_setting add column site_title text not null default '';
