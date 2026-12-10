import { notFound, unstable_rethrow } from "next/navigation";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { isMailError, type ExtensionPage } from "@semipress/extension-api";
import { extensions } from "@/extensions.generated";
import { resolveTarget, toSearchParams } from "@/lib/extensions";
import { getExtensionSetting } from "@/lib/extension-settings";
import { mailerFor } from "@/lib/mail";
import { getMailSettings } from "@/lib/mail-settings";
import { getSiteSettings } from "@/lib/site";
import { getSupabaseClient } from "@/lib/supabase";

// Extension pages are per-request in v1 (no caching).
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string; path: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function resolvePage({ params, searchParams }: Props) {
  const { id, path } = await params;
  const site = await getSiteSettings();
  return {
    id,
    path,
    resolved: await resolveTarget<ExtensionPage>({
      registry: extensions,
      id,
      path,
      searchParams: toSearchParams(await searchParams),
      lookup: getExtensionSetting,
      site: { siteTitle: site?.siteTitle ?? "", siteUrl: site?.siteUrl ?? null },
      supabase: getSupabaseClient(),
      mail: mailerFor(await getMailSettings()),
      pick: (web, key) => web.pages?.[key],
    }),
  };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { id, resolved } = await resolvePage(props);
  if (resolved.kind !== "ok" || !resolved.target.metadata) return {};
  try {
    return await resolved.target.metadata(resolved.ctx);
  } catch (err) {
    unstable_rethrow(err); // notFound() / redirect() keep working
    console.error(`Extension "${id}" failed generating page metadata:`, err);
    return {};
  }
}

export default async function ExtensionPageRoute(props: Props) {
  const { id, path, resolved } = await resolvePage(props);
  if (resolved.kind === "not-found") notFound();
  if (resolved.kind === "unavailable") {
    console.error(`Extension "${id}" can't serve /ext/${id}/${path.join("/")}: set ${resolved.missing.join(", ")} on the web host.`);
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <p>This page is unavailable right now. Please try again later.</p>
      </main>
    );
  }
  try {
    return <>{(await resolved.target.render(resolved.ctx)) as ReactNode}</>;
  } catch (err) {
    unstable_rethrow(err); // notFound() / redirect() keep working
    console.error(`Extension "${id}" failed on /ext/${id}/${path.join("/")}:`, isMailError(err) ? `MailError ${err.code}: ${err.message}` : err);
    throw new Error("This page failed to load.");
  }
}
