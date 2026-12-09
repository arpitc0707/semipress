-- 0014_site_setting_social_image.sql
-- site.yml images.social: the image shown when a link to the site is shared
-- (Open Graph / X card), uploaded to site-assets like the logo. Apply before
-- deploying a site that reads it.
alter table site_setting add column social_image_url text;
