import type { HttpMethod } from "@semipress/extension-api";
import { extensions } from "@/extensions.generated";
import { dispatchApi } from "@/lib/extensions";
import { getExtensionSetting } from "@/lib/extension-settings";
import { mailerFor } from "@/lib/mail";
import { getMailSettings } from "@/lib/mail-settings";
import { getSiteSettings } from "@/lib/site";
import { getSupabaseClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; path: string[] }> };

async function handle(method: HttpMethod, request: Request, { params }: Params): Promise<Response> {
  const { id, path } = await params;
  const site = await getSiteSettings();
  return dispatchApi({
    registry: extensions,
    id,
    path,
    method,
    request,
    lookup: getExtensionSetting,
    site: { siteTitle: site?.siteTitle ?? "", siteUrl: site?.siteUrl ?? null },
    supabase: getSupabaseClient(),
    mail: mailerFor(await getMailSettings()),
  });
}

export const GET = (request: Request, params: Params) => handle("GET", request, params);
export const POST = (request: Request, params: Params) => handle("POST", request, params);
export const PUT = (request: Request, params: Params) => handle("PUT", request, params);
export const DELETE = (request: Request, params: Params) => handle("DELETE", request, params);
