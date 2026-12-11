// The email settings, read only when an extension route or page runs. They
// live apart from getSiteSettings so ordinary pages never touch the columns
// that hold the email settings.
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MailTheme } from "@semipress/mail";
import { getSupabaseClient } from "./supabase";

export type MailSettings = {
  siteTitle: string;
  siteUrl: string | null;
  logoUrl: string | null;
  emailFrom: string | null;
  emailReplyTo: string | null;
  themeValues: MailTheme | null; // null before the first sync that stores it
};

type MailSettingsRow = {
  site_title: string;
  site_url: string | null;
  logo_url: string | null;
  email_from: string | null;
  email_reply_to: string | null;
  theme_values: MailTheme | null;
};

export function toMailSettings(row: MailSettingsRow): MailSettings {
  return {
    siteTitle: row.site_title,
    siteUrl: row.site_url?.replace(/\/+$/, "") || null,
    logoUrl: row.logo_url || null,
    emailFrom: row.email_from || null,
    emailReplyTo: row.email_reply_to || null,
    themeValues: row.theme_values ?? null,
  };
}

// Never throws: if the database is behind and lacks the columns the select
// fails, and mail is then simply "not set up".
export async function getMailSettingsWith(supabase: Pick<SupabaseClient, "from">): Promise<MailSettings | null> {
  const { data, error } = await supabase
    .from("site_setting")
    .select("site_title, site_url, logo_url, email_from, email_reply_to, theme_values")
    .eq("id", 1)
    .maybeSingle();
  if (error) {
    console.error(`Email settings unavailable (run npm run semi -- migrate?): ${error.message}`);
    return null;
  }
  if (!data) return null;
  return toMailSettings(data as MailSettingsRow);
}

export const getMailSettings = cache(async (): Promise<MailSettings | null> => getMailSettingsWith(getSupabaseClient()));
