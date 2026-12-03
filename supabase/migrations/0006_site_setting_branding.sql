-- 0006_site_setting_branding.sql
-- Branding and copy that used to be hardcoded in the web app now comes from
-- site.yml: meta description, byline author, "Home" label, subscribe URL,
-- empty-state text, and the logo/icon/favicon image URLs. All nullable —
-- a missing value means the site falls back to a neutral default (or hides
-- the element), never to another publication's branding.
alter table site_setting
  add column description text,
  add column author text,
  add column home_label text,
  add column subscribe_url text,
  add column empty_state text,
  add column logo_url text,
  add column icon_url text,
  add column favicon_url text;

-- Storage buckets the CLI uploads to. Both are public (images are served
-- straight to readers). `on conflict do nothing` keeps this safe on projects
-- where the `diagrams` bucket was created by hand earlier.
insert into storage.buckets (id, name, public)
values ('diagrams', 'diagrams', true), ('site-assets', 'site-assets', true)
on conflict (id) do nothing;
