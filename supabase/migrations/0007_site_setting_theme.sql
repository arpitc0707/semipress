-- 0007_site_setting_theme.sql
-- The theme from site.yml (fonts and colours), stored as the ready-made CSS
-- the site adds to every page: colour and font variables plus @font-face rules
-- pointing at font files in the site-assets bucket. Null means no theme: the
-- site keeps its built-in fonts and colours.
alter table site_setting
  add column theme_css text;
