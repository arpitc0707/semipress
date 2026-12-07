-- 0008_site_setting_creator_bio.sql
-- `bio` in site.yml is the creator's bio, so its columns get names that say
-- so. Done in two steps so the deployed site keeps working in between
-- (expand, then contract):
--   0008 (this file) adds creator_bio_md / creator_bio_html, copies the bio
--        into them, and stops requiring the old columns, which only the
--        previously deployed site still reads.
--   0009 drops bio_md / bio_html. Apply it after the site that reads the new
--        columns is deployed.
alter table site_setting
  add column creator_bio_md text not null default '',
  add column creator_bio_html text not null default '';

update site_setting set creator_bio_md = bio_md, creator_bio_html = bio_html;

alter table site_setting
  alter column bio_md drop not null,
  alter column bio_html drop not null;
