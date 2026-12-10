import { cache } from "react";
import { getSupabaseClient } from "./supabase";

// An extension is on for this site when semi publish synced its settings row.
export const getExtensionSetting = cache(async (id: string): Promise<{ enabled: boolean; settings: unknown }> => {
  const { data, error } = await getSupabaseClient().from("extension_setting").select("settings").eq("extension_id", id).maybeSingle();
  if (error) throw error;
  return data ? { enabled: true, settings: (data as { settings: unknown }).settings } : { enabled: false, settings: undefined };
});
