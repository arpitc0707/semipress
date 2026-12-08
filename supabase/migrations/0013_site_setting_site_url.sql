-- 0013_site_setting_site_url.sql
-- site.yml site_url: the site's public address, for absolute links in the
-- sitemap and robots.txt (later the RSS feed and social previews). Apply
-- before deploying a site that reads it.
alter table site_setting add column site_url text;
