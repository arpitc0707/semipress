-- 0012_site_setting_previous_site_url.sql
-- site.yml previous_site_url: the publication's previous home (for example its
-- Substack address). Old links to posts not on this site are sent there.
-- Apply before deploying a site that reads it.
alter table site_setting add column previous_site_url text;
