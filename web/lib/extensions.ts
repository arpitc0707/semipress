// web/lib/extensions.ts
// Finds an extension's route or page for a request and builds its context.
// Kept free of Next.js imports so it can be unit-tested. See the design's §7–§8.
import { isMailError, type HttpMethod, type RegisteredExtension, type WebContext, type WebExtension } from "@semipress/extension-api";
import { NO_MAIL, type Mail } from "./mail";

export type SettingsLookup = (id: string) => Promise<{ enabled: boolean; settings: unknown }>;
type Env = Record<string, string | undefined>;

export function missingSecrets(ext: RegisteredExtension, env: Env = process.env): string[] {
  return (ext.meta.secrets ?? []).filter((s) => s.required && !env[s.name]).map((s) => s.name);
}

export function toSearchParams(record: Record<string, string | string[] | undefined>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(record)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, v);
  }
  return params;
}

export type Resolved<T> = { kind: "ok"; ctx: WebContext; target: T } | { kind: "not-found" } | { kind: "unavailable"; missing: string[] };

export async function resolveTarget<T>(opts: {
  registry: RegisteredExtension[];
  id: string;
  path: string[];
  searchParams: URLSearchParams;
  lookup: SettingsLookup;
  site: WebContext["site"];
  supabase: unknown;
  env?: Env;
  mail?: Mail;
  pick: (web: WebExtension, key: string) => T | undefined;
}): Promise<Resolved<T>> {
  const ext = opts.registry.find((e) => e.id === opts.id);
  const [key, ...params] = opts.path;
  const target = ext?.web && key ? opts.pick(ext.web, key) : undefined;
  if (!ext || !target) return { kind: "not-found" };
  const { enabled, settings } = await opts.lookup(opts.id);
  if (!enabled) return { kind: "not-found" };
  const missing = missingSecrets(ext, opts.env);
  if (missing.length) return { kind: "unavailable", missing };
  const mail = opts.mail ?? NO_MAIL;
  return {
    kind: "ok",
    target,
    ctx: {
      settings, params, searchParams: opts.searchParams, site: opts.site, supabase: opts.supabase,
      sendMail: (m) => mail.sendMail(m),
      mailConfigured: mail.configured,
    },
  };
}

export async function dispatchApi(opts: {
  registry: RegisteredExtension[];
  id: string;
  path: string[];
  method: HttpMethod;
  request: Request;
  lookup: SettingsLookup;
  site: WebContext["site"];
  supabase: unknown;
  env?: Env;
  mail?: Mail;
}): Promise<Response> {
  const where = `/api/ext/${opts.id}/${opts.path.join("/")}`;
  const r = await resolveTarget({ ...opts, searchParams: new URL(opts.request.url).searchParams, pick: (web, key) => web.api?.[key] });
  if (r.kind === "not-found") return Response.json({ error: "Not found" }, { status: 404 });
  if (r.kind === "unavailable") {
    console.error(`Extension "${opts.id}" can't serve ${where}: set ${r.missing.join(", ")} on the web host.`);
    return Response.json({ error: "This feature is unavailable right now." }, { status: 503 });
  }
  const handler = r.target[opts.method];
  if (!handler) return Response.json({ error: "Method not allowed" }, { status: 405 });
  try {
    return await handler(opts.request, r.ctx);
  } catch (err) {
    console.error(`Extension "${opts.id}" failed on ${opts.method} ${where}:`, isMailError(err) ? `MailError ${err.code}: ${err.message}` : err);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}
