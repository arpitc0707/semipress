-- 0017_site_setting_email.sql
-- site.yml email.from / email.reply_to: the sender of emails the site sends
-- (ctx.sendMail). theme_values: the theme's font names and colours with
-- defaults filled in, for the email layout (theme_css is CSS only). Apply
-- before deploying a site that reads them.
alter table site_setting add column email_from text;
alter table site_setting add column email_reply_to text;
alter table site_setting add column theme_values jsonb;
