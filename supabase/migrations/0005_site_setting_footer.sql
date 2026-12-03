-- 0005_site_setting_footer.sql
-- Footer content from site.yml: { copyright?: string, links?: [{ label, href }] }.
-- jsonb with an empty-object default so the existing row stays valid, and a
-- site.yml without a footer block simply renders no footer.
alter table site_setting add column footer jsonb not null default '{}'::jsonb;
