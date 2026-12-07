-- 0009_site_setting_drop_bio.sql
-- Second step of the bio rename (see 0008): drop the old columns. Apply only
-- once the deployed site reads creator_bio_html; an older site would fail on
-- every page without bio_html.
alter table site_setting
  drop column bio_md,
  drop column bio_html;
