import { cache } from "react";
import type { MailTheme } from "@semipress/mail";
import { getSupabaseClient } from "./supabase";

export type NavItem = { label: string; href: string };

export type SiteFooter = { copyright: string | null; links: NavItem[] };

export type SiteSettings = {
  siteTitle: string;
  heroHeadline: string;
  publicationDescription: string | null; // site.yml hero.subheadline
  nav: NavItem[];
  footer: SiteFooter;
  creatorBioHtml: string;
  description: string | null;
  author: string | null;
  homeLabel: string;
  subscribeUrl: string | null;
  previousSiteUrl: string | null; // site.yml previous_site_url; old links to posts not here go there
  siteUrl: string | null; // site.yml site_url, no trailing slash
  emptyState: string;
  logoUrl: string | null;
  iconUrl: string | null;
  faviconUrl: string | null;
  socialImageUrl: string | null; // site.yml images.social: the link-preview image
  themeCss: string | null; // from site.yml's theme; null keeps the built-in look
  emailFrom: string | null; // site.yml email.from
  emailReplyTo: string | null; // site.yml email.reply_to
  themeValues: MailTheme | null; // theme font names and colours; null before the first sync that stores them
};

// Neutral fallbacks used when site.yml leaves a field out. They never name a
// specific publication.
export const DEFAULT_HOME_LABEL = "Home";
export const DEFAULT_EMPTY_STATE = "No posts published yet.";

export const getSiteSettings = cache(async (): Promise<SiteSettings | null> => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("site_setting")
    .select(
      "site_title, hero_headline, hero_subheadline, nav, footer, creator_bio_html, description, author, home_label, subscribe_url, previous_site_url, site_url, empty_state, logo_url, icon_url, favicon_url, social_image_url, theme_css, email_from, email_reply_to, theme_values",
    )
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as {
    site_title: string;
    hero_headline: string;
    hero_subheadline: string | null;
    nav: NavItem[];
    footer: { copyright?: string; links?: NavItem[] } | null;
    creator_bio_html: string;
    description: string | null;
    author: string | null;
    home_label: string | null;
    subscribe_url: string | null;
    previous_site_url: string | null;
    site_url: string | null;
    empty_state: string | null;
    logo_url: string | null;
    icon_url: string | null;
    favicon_url: string | null;
    social_image_url: string | null;
    theme_css: string | null;
    email_from: string | null;
    email_reply_to: string | null;
    theme_values: MailTheme | null;
  };
  return {
    siteTitle: row.site_title,
    heroHeadline: row.hero_headline,
    nav: row.nav,
    footer: { copyright: row.footer?.copyright ?? null, links: row.footer?.links ?? [] },
    publicationDescription: row.hero_subheadline || null,
    creatorBioHtml: row.creator_bio_html,
    description: row.description || null,
    author: row.author || null,
    homeLabel: row.home_label || DEFAULT_HOME_LABEL,
    subscribeUrl: row.subscribe_url || null,
    previousSiteUrl: row.previous_site_url || null,
    siteUrl: row.site_url?.replace(/\/+$/, "") || null,
    emptyState: row.empty_state || DEFAULT_EMPTY_STATE,
    logoUrl: row.logo_url,
    iconUrl: row.icon_url,
    faviconUrl: row.favicon_url,
    socialImageUrl: row.social_image_url,
    themeCss: row.theme_css || null,
    emailFrom: row.email_from || null,
    emailReplyTo: row.email_reply_to || null,
    themeValues: row.theme_values,
  };
});
