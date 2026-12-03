import { cache } from "react";
import { getSupabaseClient } from "./supabase";

export type PageData = {
  title: string;
  description: string | null;
  bodyHtml: string;
};

export const getPageBySlug = cache(async (slug: string): Promise<PageData | null> => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("page")
    .select("title, description, body_html")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as { title: string; description: string | null; body_html: string };
  return { title: row.title, description: row.description, bodyHtml: row.body_html };
});
