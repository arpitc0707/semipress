// @semipress/extension-api: what a Semipress extension exports, and a few
// helpers. Types and plain functions only, with no runtime dependencies, so
// every part of an extension (CLI, site, browser, Studio) can import it.
// The design: docs/specs/2026-12-10-extensions-platform-design.md.

/** Extension API versions this Semipress understands. */
export const SUPPORTED_APIS: readonly number[] = [1];

/** An extension id: lowercase letters and digits, words joined by single hyphens. */
export const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** HELLO_ for "hello", MY_EXT_ for "my-ext": every secret an extension declares starts with this. */
export function secretPrefix(id: string): string {
  return id.replace(/-/g, "_").toUpperCase() + "_";
}

/** ext_hello_ for "hello": the prefix for an extension's own tables (a convention). */
export function tablePrefix(id: string): string {
  return "ext_" + id.replace(/-/g, "_") + "_";
}

// ---------- Metadata (the package's "." export) ----------

export type SecretDecl = { name: string; required: boolean; description: string };

export type ExtensionMeta<S = unknown> = {
  name: string;
  description?: string;
  /** Environment variables on the host. Names must start with secretPrefix(id). */
  secrets?: SecretDecl[];
  /** YAML for the settings mapping, added to site.yml as a comment on install. */
  exampleSettings?: string;
  /** Validates the site.yml settings (undefined when omitted). Throw settingsError() on a bad value. */
  parseSettings?: (raw: unknown) => S;
};

export function defineExtension<S>(meta: ExtensionMeta<S>): ExtensionMeta<S> {
  return meta;
}

export class SettingsError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
    this.name = "SettingsError";
  }
}

export function settingsError(field: string, message: string): SettingsError {
  return new SettingsError(field, message);
}

// ---------- CLI part ("./cli") ----------

export type SyncAction = "unchanged" | "synced" | "would-sync" | "removed" | "would-remove";
export type SyncItem = { slug: string; action: SyncAction; sources: string[] };

/**
 * A postgres.js transaction: call it as a tagged template (sql`select 1`).
 * Typed loosely so this package needs no postgres dependency.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Sql = any;

export type SyncContext<S = unknown> = {
  /** Absolute path of the extension's content folder. */
  folder: string;
  /** Every file in it, relative, with "/" separators, sorted. Dotfiles are skipped. */
  files: string[];
  settings: S;
  /** A transaction; rolled back if sync throws, and always in a dry run. */
  sql: Sql;
  /** True for `semi publish --dry-run`: write nothing. */
  dryRun: boolean;
  /** Report a warning; it never stops the publish. `file` is relative to the folder. */
  warn: (message: string, file?: string) => void;
};

export type DirectiveNode = {
  name: string;
  kind: "leaf" | "container";
  attributes: Record<string, string>;
  /** The mdast children (container directives). */
  children: unknown[];
};

export type DirectiveContext<S = unknown> = {
  settings: S;
  /** site.yml's site_url, or null. */
  siteUrl: string | null;
  /** HTML of a container directive's children. */
  renderChildren: () => string;
};

export type DirectiveDef<S = unknown> = {
  kind: "leaf" | "container";
  /** HTML for the site, at publish time. Per-reader content belongs in a widget (widgetHtml). */
  html: (node: DirectiveNode, ctx: DirectiveContext<S>) => string;
  /** Markdown for the newsletter copy, or null to leave the directive out. */
  email: (node: DirectiveNode, ctx: DirectiveContext<S>) => string | null;
  /** A warning about this use (for example an unknown product), or undefined. */
  check?: (node: DirectiveNode, ctx: DirectiveContext<S>) => string | undefined;
};

export type CliExtension<S = unknown> = {
  sync?: (ctx: SyncContext<S>) => Promise<SyncItem[]>;
  directives?: Record<string, DirectiveDef<S>>;
};

export function defineCliExtension<S>(ext: CliExtension<S>): CliExtension<S> {
  return ext;
}

// ---------- Site part ("./web") ----------

export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE";

// ---------- Email (core; see docs/specs/2026-12-10-email-sending-design.md) ----------

export type MailMessage = {
  /** Exactly one address. */
  to: string;
  subject: string;
  /** The body only; the core wraps it in the publication's layout. Escape reader-supplied text with escapeHtml. */
  html: string;
  /** Plain-text body; derived from html when absent. */
  text?: string;
  replyTo?: string;
  /** Footer line saying why the reader got this, e.g. "You joined the waitlist on example.com." */
  reason?: string;
};
export type MailErrorCode = "not-configured" | "invalid" | "rejected" | "failed";
export function isMailError(err: unknown): err is Error & { code: MailErrorCode; status?: number } {
  return err instanceof Error && err.name === "MailError" && typeof (err as { code?: unknown }).code === "string";
}

export type WebContext<S = unknown> = {
  settings: S;
  /** Path segments after the route key: /api/ext/hello/greeting/a/b → ["a", "b"]. */
  params: string[];
  searchParams: URLSearchParams;
  site: { siteTitle: string; siteUrl: string | null };
  /** The site's read-only (anon key) Supabase client. */
  supabase: unknown;
  /** Sends one email in the publication's layout. Throws a MailError (see isMailError). */
  sendMail: (message: MailMessage) => Promise<{ id: string }>;
  /** False when email.from is missing or no real transport is set up; sendMail then throws "not-configured". In production, set up means email.from plus RESEND_API_KEY (MAIL_TRANSPORT=log isn't allowed there). In development without a key, emails are printed and this is true. MAIL_TRANSPORT=resend without a key is not set up anywhere. */
  mailConfigured: boolean;
};

export type ApiHandler<S = unknown> = (request: Request, ctx: WebContext<S>) => Response | Promise<Response>;

export type ExtensionPage<S = unknown> = {
  /** Returns a React node. Rendered inside the site's layout. */
  render: (ctx: WebContext<S>) => unknown;
  metadata?: (ctx: WebContext<S>) => { title?: string; description?: string } | Promise<{ title?: string; description?: string }>;
};

export type WebExtension<S = unknown> = {
  /** Keyed by the first path segment: api.checkout serves /api/ext/<id>/checkout/... */
  api?: Record<string, Partial<Record<HttpMethod, ApiHandler<S>>>>;
  /** Keyed by the first path segment: pages.thanks serves /ext/<id>/thanks/... */
  pages?: Record<string, ExtensionPage<S>>;
};

export function defineWebExtension<S>(ext: WebExtension<S>): WebExtension<S> {
  return ext;
}

// ---------- Browser part ("./web-client") ----------

export type WidgetComponentProps = { props: Record<string, unknown> };

export type WebClientExtension = {
  /** React components, keyed by directive widget name, each taking WidgetComponentProps. */
  widgets?: Record<string, unknown>;
};

export function defineWebClientExtension(ext: WebClientExtension): WebClientExtension {
  return ext;
}

// ---------- Studio part ("./studio") ----------

export type StudioPanel = {
  /** The nav label. */
  label: string;
  /** The panel's HTML file, relative to the package folder, such as "panel/index.html". */
  entry: string;
  /** Extra iframe sandbox permissions. */
  allow?: ("downloads" | "popups")[];
};

export type StudioExtension = { panel?: StudioPanel };

export function defineStudioExtension(ext: StudioExtension): StudioExtension {
  return ext;
}

// ---------- Registries (generated files use these) ----------

/* eslint-disable @typescript-eslint/no-explicit-any */
export type RegisteredExtension = {
  id: string;
  package: string;
  meta: ExtensionMeta<any>;
  cli?: CliExtension<any>;
  web?: WebExtension<any>;
  studio?: StudioExtension;
};
/* eslint-enable @typescript-eslint/no-explicit-any */

export type RegisteredClientExtension = { id: string; webClient?: WebClientExtension };

// ---------- Studio panel protocol (postMessage) ----------

export type PanelOp = "list" | "read" | "write" | "remove" | "context";
export type PanelRequest = { id: string; op: PanelOp; args?: Record<string, unknown> };
export type PanelReply = { id: string; ok: true; result: unknown } | { id: string; ok: false; error: string };

// ---------- Helpers ----------

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/**
 * The spot a directive's interactive widget mounts on the site. The fallback
 * shows without JavaScript and until the widget loads.
 */
export function widgetHtml(id: string, name: string, props: Record<string, unknown>, fallbackHtml: string): string {
  return `<div data-semipress-widget="${escapeHtml(`${id}:${name}`)}" data-props="${escapeHtml(JSON.stringify(props))}">${fallbackHtml}</div>`;
}

/** Reads a marker's attributes (already unescaped, as element.dataset gives them). */
export function parseWidgetMarker(
  widget: string | null,
  props: string | null,
): { id: string; name: string; props: Record<string, unknown> } | null {
  if (!widget) return null;
  const colon = widget.indexOf(":");
  if (colon <= 0 || colon === widget.length - 1) return null;
  let parsed: unknown = {};
  if (props !== null) {
    try {
      parsed = JSON.parse(props);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  return { id: widget.slice(0, colon), name: widget.slice(colon + 1), props: parsed as Record<string, unknown> };
}
