# Extensions platform v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build v1 of the extensions platform specified in `docs/specs/2026-12-10-extensions-platform-design.md` (§1–§13; §14 is designed only and is not built here): packages that add a sync step, directives, site routes, secrets and a Studio panel, installed with `semi extension add`.

**Architecture:** A new types-only workspace package, `@semipress/extension-api`, defines what an extension exports. `semi extension add|remove|list|regenerate` (in `cli/src/extensions/`) installs packages at the repo root, records them in `extensions.json`, and regenerates four committed registry files that statically import each extension's parts for the CLI, the site (server and browser) and the Studio. `semi publish` resolves the extensions `site.yml` enables, syncs their settings to `extension_setting`, runs each extension's sync in its own transaction, and renders extension directives. The site dispatches `/api/ext/<id>/*` and `/ext/<id>/*` to extensions and mounts directive widgets in `PostBody`; the Studio hosts each panel in a sandboxed iframe and answers its `postMessage` file API. A neutral example extension (`packages/example-extension`, id `hello`) is the test fixture and the docs' worked example.

**Tech Stack:** Node.js ≥ 22.9, TypeScript, npm workspaces, `node:test` + `tsx`, postgres.js, the `yaml` package (Document API), Next.js 15 App Router, React 19.

## Global Constraints

- Work on a local branch, `extensions-platform`, merged into `main` locally when done (no pull request). Before each commit, `git fetch` and rebase onto `origin/main` (the owner edits on GitHub too).
- Commits use conventional prefixes (`feat(cli):`, `feat(web):`, `feat(studio):`, `feat(ext-api):`, `test:`, `docs:`), a DCO sign-off (`git commit -s`), and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Public repo: nothing in code, tests, docs or commit messages may name a specific publication, or mention whiteboards, cohorts or payments products. Use the `hello` example.
- With no extensions installed and no `extensions` key in `site.yml`, every app behaves exactly as today. Generated registries then export `[]`.
- Extension id: `^[a-z0-9]+(-[a-z0-9]+)*$`. Secret names start with the id upper-cased, hyphens as underscores, plus `_` (`hello` → `HELLO_`). Tables start with `ext_<id with hyphens as underscores>_`.
- Supported extension API versions: `[1]`.
- Core directive names, reserved: `prompt`, `diagram`, `subscribe`, `series-list`, `video`.
- Core folders an extension folder can't be in: `posts`, `pages`, `series`, `diagrams`, `assets`, `drafts`.
- Reserved slugs become `p`, `series`, `topics`, `feed`, `api`, `go`, `ext`.
- Studio panel file API: paths relative to the extension's folder; reject absolute paths, any `..` segment, NUL bytes, and real paths outside the folder; writes cap at 10 MB (10 × 1024 × 1024 bytes).
- **Never run tests against a live publication's database.** DB-gated tests (`SUPABASE_DB_URL`) run only against a throwaway local Postgres (see "Local database for DB tests" below). Without `SUPABASE_DB_URL` they skip.
- Copy (errors, docs): plain sentences; Substack as the example platform; public docs assume the basics.

### Local database for DB tests

There's no Docker and no throwaway Supabase project. Use embedded Postgres in the session scratchpad (never in the repo):

```bash
cd "$SCRATCH" && npm init -y >/dev/null && npm install embedded-postgres
node -e '
const EP = require("embedded-postgres").default;
const pg = new EP({ databaseDir: "./pgdata", user: "postgres", password: "pw", port: 54329, persistent: false });
(async () => { await pg.initialise(); await pg.start(); console.log("started"); })();
' &
PSQL=/opt/homebrew/opt/libpq/bin/psql
URL=postgres://postgres:pw@127.0.0.1:54329/postgres
$PSQL "$URL" -c "create schema if not exists storage; create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);"
for f in /Users/arpit/semipress/supabase/migrations/*.sql; do $PSQL "$URL" -v ON_ERROR_STOP=1 -f "$f"; done
```

Run DB tests with `SUPABASE_DB_URL=$URL SUPABASE_URL=http://127.0.0.1:9 SUPABASE_SERVICE_ROLE_KEY=x npm test` in `cli/`. Stop the Postgres process afterwards.

## File structure

```
package.json                                   MODIFY  workspaces += "packages/*"
extensions.json                                CREATE  { "extensions": [] }: installed extensions (generated)
packages/extension-api/
  package.json, src/index.ts                   CREATE  types + helpers (no runtime deps)
  test/index.test.ts                           CREATE
packages/example-extension/                    CREATE  id "hello": the fixture and docs example
  package.json
  src/index.ts  src/cli.ts  src/web.tsx  src/web-client.tsx  src/studio.ts
  migrations/0001_note.sql
  panel/index.html  panel/panel.js
  test/hello.test.ts
supabase/migrations/0016_extension_setting.sql CREATE
cli/
  package.json                                 MODIFY  deps += yaml, @semipress/extension-api
  src/extensions.generated.ts                  CREATE  generated registry (CLI)
  src/extensions/paths.ts                      CREATE  repo root
  src/extensions/registry.ts                   CREATE  read packages, compatibility checks, generate registries
  src/extensions/site-entry.ts                 CREATE  add/remove the site.yml entry (comment-preserving)
  src/extensions/commands.ts                   CREATE  add/remove/list/regenerate + npm installer
  src/extensions/runtime.ts                    CREATE  resolveEnabled, listFolderFiles
  src/extensions/sync.ts                       CREATE  settings sync, per-extension sync in a transaction
  src/extensions/directives.ts                 CREATE  directive runtime, html/email/check/fingerprint
  src/index.ts                                 MODIFY  `semi extension`, publish warnings
  src/publish.ts                               MODIFY  extensions + warnings in PublishResult
  src/sync/sync-site.ts                        MODIFY  validate `extensions`
  src/sync/sync-post.ts, sync-page.ts          MODIFY  directives option, fingerprint in hash
  src/content/render-html.ts                   MODIFY  extension directives
  src/content/render-email.ts                  MODIFY  extension email fallback
  src/sync/shared.ts, src/schema.ts            MODIFY  reserved "ext"; extension directives in schema
  src/lib.ts                                   MODIFY  exports for the Studio
  test/extension-*.test.ts                     CREATE
web/
  package.json, next.config.ts                 MODIFY  extension-api dep; transpile extension packages
  extensions.generated.ts                      CREATE  generated registry (server)
  extensions.client.generated.ts               CREATE  generated registry (browser)
  lib/extensions.ts                            CREATE  missingSecrets, resolveTarget, dispatchApi
  lib/extension-settings.ts                    CREATE  read extension_setting
  app/api/ext/[id]/[...path]/route.ts          CREATE
  app/ext/[id]/[...path]/page.tsx              CREATE
  components/post/widgets.tsx                  CREATE  mountWidgets
  components/post/PostBody.tsx                 MODIFY  mount widgets
  test/extensions.test.ts                      CREATE
studio/
  package.json, next.config.ts                 MODIFY  extension-api dep; transpile extension packages
  extensions.generated.ts                      CREATE  generated registry (Studio)
  lib/extensions.ts                            CREATE  enabled panels for the content folder
  lib/extension-files.ts                       CREATE  safe list/read/write/remove
  lib/panel-ops.ts                             CREATE  op dispatcher
  lib/panel-bridge.ts                          CREATE  postMessage request → reply
  lib/auth.ts                                  MODIFY  allow GET /ext-assets/* without the cookie
  app/api/ext/route.ts                         CREATE  list panels (nav)
  app/api/ext/[id]/files/route.ts              CREATE  file API
  app/ext-assets/[id]/[...path]/route.ts       CREATE  serve panel files
  app/ext/[id]/page.tsx                        CREATE  panel page
  components/ExtensionPanel.tsx                CREATE  iframe + bridge
  components/SectionNav.tsx                    MODIFY  extension nav items
  test/extension-files.test.ts, panel-bridge.test.ts, auth.test.ts  CREATE/MODIFY
documentation.md, roadmap.md, CLAUDE.md        MODIFY
```

---

### Task 1: `@semipress/extension-api`

**Files:**
- Create: `packages/extension-api/package.json`, `packages/extension-api/src/index.ts`, `packages/extension-api/test/index.test.ts`, `extensions.json`
- Modify: `package.json` (root), `cli/package.json`, `web/package.json`, `studio/package.json`

**Interfaces:**
- Produces (all from `@semipress/extension-api`): `SUPPORTED_APIS`, `ID_RE`, `secretPrefix(id)`, `tablePrefix(id)`, `SecretDecl`, `ExtensionMeta<S>`, `defineExtension`, `SettingsError`, `settingsError(field, message)`, `SyncAction`, `SyncItem`, `Sql`, `SyncContext<S>`, `DirectiveNode`, `DirectiveContext<S>`, `DirectiveDef<S>`, `CliExtension<S>`, `defineCliExtension`, `HttpMethod`, `WebContext<S>`, `ApiHandler<S>`, `ExtensionPage<S>`, `WebExtension<S>`, `defineWebExtension`, `WidgetComponentProps`, `WebClientExtension`, `defineWebClientExtension`, `StudioPanel`, `StudioExtension`, `defineStudioExtension`, `RegisteredExtension`, `RegisteredClientExtension`, `PanelOp`, `PanelRequest`, `PanelReply`, `escapeHtml(s)`, `widgetHtml(id, name, props, fallbackHtml)`, `parseWidgetMarker(widget, props)`.

- [ ] **Step 1: Create the branch and the package skeleton**

```bash
cd /Users/arpit/semipress && git fetch && git checkout -b extensions-platform origin/main
mkdir -p packages/extension-api/src packages/extension-api/test
```

`packages/extension-api/package.json`:

```json
{
  "name": "@semipress/extension-api",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "Types and small helpers for writing Semipress extensions.",
  "exports": { ".": "./src/index.ts" },
  "scripts": { "test": "node --import tsx --test test/**/*.test.ts" },
  "devDependencies": { "tsx": "^4.19.1", "typescript": "^5.6.3" }
}
```

Root `package.json`: change `"workspaces": ["cli", "web", "studio"]` to `"workspaces": ["cli", "web", "studio", "packages/*"]`.

Add `"@semipress/extension-api": "*"` to `dependencies` in `cli/package.json`, `web/package.json` and `studio/package.json`. Also add `"yaml": "^2.6.0"` to `cli/package.json` `dependencies` (used in Task 4).

`extensions.json` (repo root):

```json
{
  "extensions": []
}
```

- [ ] **Step 2: Write the failing tests**

`packages/extension-api/test/index.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { ID_RE, SettingsError, escapeHtml, parseWidgetMarker, secretPrefix, settingsError, tablePrefix, widgetHtml } from "../src/index.ts";

test("ids are lowercase words joined by single hyphens", () => {
  for (const ok of ["hello", "my-ext", "a1"]) assert.ok(ID_RE.test(ok), ok);
  for (const bad of ["Hello", "my_ext", "-a", "a-", "a--b", ""]) assert.ok(!ID_RE.test(bad), bad);
});

test("secret and table prefixes come from the id", () => {
  assert.equal(secretPrefix("hello"), "HELLO_");
  assert.equal(secretPrefix("my-ext"), "MY_EXT_");
  assert.equal(tablePrefix("my-ext"), "ext_my_ext_");
});

test("settingsError carries the field", () => {
  const err = settingsError("greeting", "expected a string");
  assert.ok(err instanceof SettingsError);
  assert.equal(err.field, "greeting");
  assert.equal(err.message, "expected a string");
});

test("escapeHtml escapes the five special characters", () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
});

test("a widget marker round-trips its props, even with quotes and tags", () => {
  const html = widgetHtml("hello", "greet", { name: `O'Brien "<b>"` }, "<p>fallback</p>");
  assert.match(html, /^<div data-semipress-widget="hello:greet" data-props="[^"]*"><p>fallback<\/p><\/div>$/);
  const props = html.match(/data-props="([^"]*)"/)![1]
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  assert.deepEqual(parseWidgetMarker("hello:greet", props), { id: "hello", name: "greet", props: { name: `O'Brien "<b>"` } });
});

test("parseWidgetMarker rejects malformed markers", () => {
  assert.equal(parseWidgetMarker(null, "{}"), null);
  assert.equal(parseWidgetMarker("nocolon", "{}"), null);
  assert.equal(parseWidgetMarker("hello:greet", "not json"), null);
  assert.equal(parseWidgetMarker("hello:greet", "[1]"), null);
  assert.deepEqual(parseWidgetMarker("hello:greet", null), { id: "hello", name: "greet", props: {} });
});
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `cd /Users/arpit/semipress && npm install && npm test -w @semipress/extension-api`
Expected: FAIL, `Cannot find module '../src/index.ts'`.

- [ ] **Step 4: Write the package**

`packages/extension-api/src/index.ts`:

```ts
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

export type WebContext<S = unknown> = {
  settings: S;
  /** Path segments after the route key: /api/ext/hello/greeting/a/b → ["a", "b"]. */
  params: string[];
  searchParams: URLSearchParams;
  site: { siteTitle: string; siteUrl: string | null };
  /** The site's read-only (anon key) Supabase client. */
  supabase: unknown;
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
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `npm test -w @semipress/extension-api`
Expected: PASS, 6 tests.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json extensions.json packages/extension-api cli/package.json web/package.json studio/package.json
git commit -s -m "feat(ext-api): add @semipress/extension-api types and helpers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The example extension (`hello`)

**Files:**
- Create: everything under `packages/example-extension/`

**Interfaces:**
- Consumes: Task 1's `defineExtension`, `defineCliExtension`, `defineWebExtension`, `defineWebClientExtension`, `defineStudioExtension`, `settingsError`, `widgetHtml`, `escapeHtml`, `SyncItem`.
- Produces: package `semipress-ext-hello` (id `hello`, api 1) with: settings `{ greeting: string }` (default `"Hello"`); required secret `HELLO_API_KEY`; directive `::greet{name}`; sync of `<slug>.md` files to `ext_hello_note (slug, body, content_hash, updated_at)`; API route `greeting` (`GET` → `{ greeting }`); page `notes`; panel `{ label: "Notes", entry: "panel/index.html" }`. Used as the fixture in Tasks 3–9.

- [ ] **Step 1: Write the failing test**

`packages/example-extension/test/hello.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import meta from "../src/index.ts";
import cli from "../src/cli.ts";

const ctx = (greeting = "Hi") => ({ settings: { greeting }, siteUrl: null, renderChildren: () => "" });
const node = (attributes: Record<string, string>) => ({ name: "greet", kind: "leaf" as const, attributes, children: [] });

test("settings default to Hello and reject a non-string greeting", () => {
  assert.deepEqual(meta.parseSettings!(undefined), { greeting: "Hello" });
  assert.deepEqual(meta.parseSettings!({ greeting: "Hi" }), { greeting: "Hi" });
  assert.throws(() => meta.parseSettings!({ greeting: 3 }), (err: Error & { field?: string }) => err.field === "greeting");
  assert.throws(() => meta.parseSettings!(["x"]), (err: Error & { field?: string }) => err.field === "settings");
});

test("::greet renders a widget marker with an escaped fallback", () => {
  const html = cli.directives!.greet.html(node({ name: "<Ann>" }), ctx());
  assert.match(html, /data-semipress-widget="hello:greet"/);
  assert.match(html, /<p class="hello-greet">Hi, &lt;Ann&gt;!<\/p>/);
});

test("::greet has a Markdown email fallback and warns without a name", () => {
  assert.equal(cli.directives!.greet.email(node({ name: "Ann" }), ctx()), "Hi, Ann!");
  assert.equal(cli.directives!.greet.check!(node({ name: "Ann" }), ctx()), undefined);
  assert.match(cli.directives!.greet.check!(node({}), ctx()) ?? "", /no name/);
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `mkdir -p packages/example-extension/test && npm test -w semipress-ext-hello`
Expected: FAIL, no workspace `semipress-ext-hello` (or `Cannot find module`).

- [ ] **Step 3: Write the extension**

`packages/example-extension/package.json`:

```json
{
  "name": "semipress-ext-hello",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "Example Semipress extension, used by the core's tests and docs.",
  "semipress": { "id": "hello", "api": 1 },
  "exports": {
    ".": "./src/index.ts",
    "./cli": "./src/cli.ts",
    "./web": "./src/web.tsx",
    "./web-client": "./src/web-client.tsx",
    "./studio": "./src/studio.ts"
  },
  "files": ["src", "migrations", "panel"],
  "scripts": { "test": "node --import tsx --test test/**/*.test.ts" },
  "dependencies": { "@semipress/extension-api": "*" },
  "peerDependencies": { "react": "^19.0.0" },
  "devDependencies": { "tsx": "^4.19.1", "typescript": "^5.6.3" }
}
```

`packages/example-extension/src/index.ts`:

```ts
import { defineExtension, settingsError } from "@semipress/extension-api";

export type HelloSettings = { greeting: string };

export default defineExtension<HelloSettings>({
  name: "Hello",
  description: "Example extension: a greeting directive, notes synced from files, an API route, a page and a Studio panel.",
  secrets: [{ name: "HELLO_API_KEY", required: true, description: "Any value. The example only checks that it is set." }],
  exampleSettings: "greeting: Hi",
  parseSettings(raw) {
    if (raw === undefined || raw === null) return { greeting: "Hello" };
    if (typeof raw !== "object" || Array.isArray(raw)) throw settingsError("settings", "expected a mapping");
    const greeting = (raw as Record<string, unknown>).greeting ?? "Hello";
    if (typeof greeting !== "string" || !greeting) throw settingsError("greeting", "expected a non-empty string");
    return { greeting };
  },
});
```

`packages/example-extension/src/cli.ts`:

```ts
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { defineCliExtension, escapeHtml, widgetHtml, type SyncItem } from "@semipress/extension-api";
import type { HelloSettings } from "./index.ts";

const NOTE = /^[a-z0-9-]+\.md$/;

export default defineCliExtension<HelloSettings>({
  // Each <slug>.md at the top of the folder becomes a row in ext_hello_note.
  async sync(ctx) {
    const items: SyncItem[] = [];
    const seen = new Set<string>();
    for (const file of ctx.files) {
      if (!NOTE.test(file)) {
        ctx.warn(`Skipped ${file}: notes are <slug>.md files at the top of the folder.`, file);
        continue;
      }
      const slug = file.slice(0, -3);
      seen.add(slug);
      const body = await fs.readFile(path.join(ctx.folder, file), "utf8");
      const hash = createHash("sha256").update(body).digest("hex");
      const [row] = await ctx.sql`select content_hash from ext_hello_note where slug = ${slug}`;
      if (row?.content_hash === hash) {
        items.push({ slug, action: "unchanged", sources: [file] });
        continue;
      }
      if (!ctx.dryRun) {
        await ctx.sql`
          insert into ext_hello_note (slug, body, content_hash) values (${slug}, ${body}, ${hash})
          on conflict (slug) do update set body = excluded.body, content_hash = excluded.content_hash, updated_at = now()
        `;
      }
      items.push({ slug, action: ctx.dryRun ? "would-sync" : "synced", sources: [file] });
    }
    const rows: { slug: string }[] = await ctx.sql`select slug from ext_hello_note order by slug`;
    for (const { slug } of rows) {
      if (seen.has(slug)) continue;
      if (!ctx.dryRun) await ctx.sql`delete from ext_hello_note where slug = ${slug}`;
      items.push({ slug, action: ctx.dryRun ? "would-remove" : "removed", sources: [] });
    }
    return items;
  },
  directives: {
    greet: {
      kind: "leaf",
      html(node, ctx) {
        const name = node.attributes.name || "reader";
        const fallback = `<p class="hello-greet">${escapeHtml(ctx.settings.greeting)}, ${escapeHtml(name)}!</p>`;
        return widgetHtml("hello", "greet", { greeting: ctx.settings.greeting, name }, fallback);
      },
      email: (node, ctx) => `${ctx.settings.greeting}, ${node.attributes.name || "reader"}!`,
      check: (node) => (node.attributes.name ? undefined : '::greet has no name, so it greets "reader".'),
    },
  },
});
```

`packages/example-extension/src/web.tsx`:

```tsx
import { defineWebExtension } from "@semipress/extension-api";
import type { HelloSettings } from "./index.ts";

type SupabaseLike = {
  from(table: string): { select(columns: string): { order(column: string): PromiseLike<{ data: unknown[] | null }> } };
};

export default defineWebExtension<HelloSettings>({
  api: {
    greeting: { GET: (_request, ctx) => Response.json({ greeting: ctx.settings.greeting }) },
  },
  pages: {
    notes: {
      metadata: () => ({ title: "Notes" }),
      async render(ctx) {
        const { data } = await (ctx.supabase as SupabaseLike).from("ext_hello_note").select("slug, body").order("slug");
        const notes = (data ?? []) as { slug: string; body: string }[];
        return (
          <main className="mx-auto max-w-2xl px-4 py-12">
            <h1 className="font-serif text-3xl">{ctx.settings.greeting}: notes</h1>
            <ul className="mt-6 space-y-2">
              {notes.map((n) => (
                <li key={n.slug}>
                  <strong>{n.slug}</strong>: {n.body}
                </li>
              ))}
            </ul>
          </main>
        );
      },
    },
  },
});
```

`packages/example-extension/src/web-client.tsx`:

```tsx
"use client";
import { useState } from "react";
import { defineWebClientExtension, type WidgetComponentProps } from "@semipress/extension-api";

function Greet({ props }: WidgetComponentProps) {
  const [waves, setWaves] = useState(0);
  return (
    <p className="hello-greet">
      {String(props.greeting)}, {String(props.name)}!{" "}
      <button type="button" onClick={() => setWaves((w) => w + 1)}>
        Wave ({waves})
      </button>
    </p>
  );
}

export default defineWebClientExtension({ widgets: { greet: Greet } });
```

`packages/example-extension/src/studio.ts`:

```ts
import { defineStudioExtension } from "@semipress/extension-api";

export default defineStudioExtension({ panel: { label: "Notes", entry: "panel/index.html" } });
```

`packages/example-extension/migrations/0001_note.sql`:

```sql
-- The hello example extension's notes, synced from <content>/hello/<slug>.md.
create table ext_hello_note (
  slug         text primary key,
  body         text not null,
  content_hash text not null,
  updated_at   timestamptz not null default now()
);
alter table ext_hello_note enable row level security;
create policy ext_hello_note_read_all on ext_hello_note for select using (true);
```

`packages/example-extension/panel/index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Notes</title>
    <style>
      body { font: 14px/1.5 system-ui, sans-serif; margin: 24px; max-width: 640px; }
      textarea { width: 100%; height: 200px; font: inherit; }
      input { width: 100%; font: inherit; margin: 8px 0; }
    </style>
  </head>
  <body>
    <h1>Notes</h1>
    <ul id="files"></ul>
    <input id="name" placeholder="new-note.md" />
    <textarea id="body"></textarea>
    <p><button id="save" type="button">Save</button> <span id="status"></span></p>
    <script src="panel.js"></script>
  </body>
</html>
```

`packages/example-extension/panel/panel.js`:

```js
// Talks to the Studio over postMessage (see @semipress/extension-api PanelRequest/PanelReply).
let nextId = 0;
const pending = new Map();

function call(op, args) {
  const id = String(++nextId);
  parent.postMessage({ id, op, args }, "*");
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

window.addEventListener("message", (event) => {
  if (event.source !== parent) return;
  const reply = event.data;
  const waiting = pending.get(reply && reply.id);
  if (!waiting) return;
  pending.delete(reply.id);
  if (reply.ok) waiting.resolve(reply.result);
  else waiting.reject(new Error(reply.error));
});

const $ = (id) => document.getElementById(id);

async function refresh() {
  const { entries } = await call("list", {});
  const list = $("files");
  list.innerHTML = "";
  for (const entry of entries.filter((e) => e.type === "file")) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = "#";
    link.textContent = entry.path;
    link.onclick = async (event) => {
      event.preventDefault();
      const { content } = await call("read", { path: entry.path });
      $("name").value = entry.path;
      $("body").value = content;
    };
    item.append(link);
    list.append(item);
  }
}

$("save").onclick = async () => {
  try {
    await call("write", { path: $("name").value, content: $("body").value });
    $("status").textContent = "Saved.";
    await refresh();
  } catch (err) {
    $("status").textContent = err.message;
  }
};

refresh().catch((err) => {
  $("status").textContent = err.message;
});
```

- [ ] **Step 4: Install and run the test**

Run: `npm install && npm test -w semipress-ext-hello`
Expected: PASS, 3 tests. `ls -l node_modules/semipress-ext-hello` shows a symlink to `../packages/example-extension`.

- [ ] **Step 5: Commit**

```bash
git add packages/example-extension package-lock.json
git commit -s -m "feat(ext-api): add the hello example extension

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Reading packages and generating registries

**Files:**
- Create: `cli/src/extensions/paths.ts`, `cli/src/extensions/registry.ts`, `cli/src/extensions.generated.ts`, `web/extensions.generated.ts`, `web/extensions.client.generated.ts`, `studio/extensions.generated.ts`, `cli/test/extension-registry.test.ts`

**Interfaces:**
- Consumes: Task 1 types; Task 2's package as a fixture.
- Produces (from `cli/src/extensions/registry.ts`):
  - `CORE_DIRECTIVES: readonly string[]`, `EXTENSIONS_FILE = "extensions.json"`
  - `type InstalledEntry = { id: string; package: string }`, `type ExtensionsFile = { extensions: InstalledEntry[] }`
  - `readExtensionsFile(repoRoot): Promise<ExtensionsFile>`, `writeExtensionsFile(repoRoot, file): Promise<void>`
  - `packageDir(repoRoot, pkg): string`
  - `type PackageInfo = { id; api; name; version; dir; parts: Part[]; exports }`, `readPackage(repoRoot, pkg): Promise<PackageInfo>`
  - `type Loaded = { info: PackageInfo; meta: ExtensionMeta; cli?: CliExtension }`, `loadForCli(info): Promise<Loaded>`
  - `checkCompatible(all: Loaded[]): void` (throws `ConfigError`)
  - `generateRegistries(infos: PackageInfo[]): { file: string; content: string }[]`
  - `writeRegistries(repoRoot, infos): Promise<void>`, `staleRegistries(repoRoot, infos): Promise<string[]>`
- Produces (from `cli/src/extensions/paths.ts`): `repoRoot(): string` (honours `SEMI_REPO_ROOT`).
- Produces: the four generated files, each exporting `extensions` (`RegisteredExtension[]`, or `RegisteredClientExtension[]` for the browser file).

- [ ] **Step 1: Write the failing tests**

`cli/test/extension-registry.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkCompatible,
  generateRegistries,
  loadForCli,
  readExtensionsFile,
  readPackage,
  staleRegistries,
  type Loaded,
} from "../src/extensions/registry.ts";
import { ConfigError } from "../src/errors.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLE = path.join(REPO, "packages", "example-extension");

// A throwaway repo root whose node_modules holds the given packages.
export async function tempRepo(packages: Record<string, string | object> = {}): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "semi-ext-"));
  await fs.mkdir(path.join(root, "node_modules"), { recursive: true });
  for (const [name, source] of Object.entries(packages)) {
    const dir = path.join(root, "node_modules", ...name.split("/"));
    await fs.mkdir(path.dirname(dir), { recursive: true });
    if (typeof source === "string") await fs.symlink(source, dir, "dir");
    else {
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "package.json"), JSON.stringify(source));
    }
  }
  return root;
}

test("readPackage reads the example's id, api and parts", async () => {
  const root = await tempRepo({ "semipress-ext-hello": EXAMPLE });
  const info = await readPackage(root, "semipress-ext-hello");
  assert.equal(info.id, "hello");
  assert.equal(info.api, 1);
  assert.deepEqual(info.parts, ["cli", "web", "web-client", "studio"]);
});

test("readPackage refuses packages that aren't valid extensions", async () => {
  const root = await tempRepo({
    plain: { name: "plain", exports: { ".": "./x.js" } },
    "bad-id": { name: "bad-id", semipress: { id: "Bad_Id", api: 1 }, exports: { ".": "./x.js" } },
    future: { name: "future", semipress: { id: "future", api: 2 }, exports: { ".": "./x.js" } },
    nometa: { name: "nometa", semipress: { id: "nometa", api: 1 }, exports: { "./cli": "./x.js" } },
  });
  await assert.rejects(readPackage(root, "plain"), (e: Error) => e instanceof ConfigError && /no "semipress" field/.test(e.message));
  await assert.rejects(readPackage(root, "bad-id"), /invalid extension id "Bad_Id"/);
  await assert.rejects(readPackage(root, "future"), /built for extension API 2/);
  await assert.rejects(readPackage(root, "nometa"), /no "\." export/);
  await assert.rejects(readPackage(root, "missing"), /Is it installed\?/);
});

test("loadForCli imports the metadata and the CLI part", async () => {
  const root = await tempRepo({ "semipress-ext-hello": EXAMPLE });
  const loaded = await loadForCli(await readPackage(root, "semipress-ext-hello"));
  assert.equal(loaded.meta.name, "Hello");
  assert.ok(loaded.cli?.directives?.greet);
});

const fake = (id: string, over: Partial<Loaded> = {}): Loaded => ({
  info: { id, api: 1, name: `ext-${id}`, version: "1.0.0", dir: "/x", parts: ["cli"], exports: {} },
  meta: { name: id },
  ...over,
});

test("checkCompatible refuses clashes and badly named secrets", () => {
  assert.doesNotThrow(() => checkCompatible([fake("a"), fake("b")]));
  assert.throws(() => checkCompatible([fake("a"), fake("a")]), /Two installed extensions use the id "a"/);
  assert.throws(
    () => checkCompatible([fake("a", { meta: { name: "a", secrets: [{ name: "KEY", required: true, description: "" }] } })]),
    /declares the secret KEY; an extension's secrets must start with A_/,
  );
  const directive = { kind: "leaf" as const, html: () => "", email: () => null };
  assert.throws(() => checkCompatible([fake("a", { cli: { directives: { diagram: directive } } })]), /::diagram, which the core already uses/);
  assert.throws(
    () => checkCompatible([fake("a", { cli: { directives: { x: directive } } }), fake("b", { cli: { directives: { x: directive } } })]),
    /::x, which the extension "a" already uses/,
  );
});

test("generateRegistries imports each part an extension has", async () => {
  const root = await tempRepo({ "semipress-ext-hello": EXAMPLE });
  const files = Object.fromEntries(generateRegistries([await readPackage(root, "semipress-ext-hello")]).map((f) => [f.file, f.content]));
  assert.deepEqual(Object.keys(files).sort(), [
    "cli/src/extensions.generated.ts",
    "studio/extensions.generated.ts",
    "web/extensions.client.generated.ts",
    "web/extensions.generated.ts",
  ]);
  assert.match(files["cli/src/extensions.generated.ts"], /import meta_0 from "semipress-ext-hello";/);
  assert.match(files["cli/src/extensions.generated.ts"], /import cli_0 from "semipress-ext-hello\/cli";/);
  assert.match(files["cli/src/extensions.generated.ts"], /\{ id: "hello", package: "semipress-ext-hello", meta: meta_0, cli: cli_0 \}/);
  assert.match(files["web/extensions.client.generated.ts"], /import webClient_0 from "semipress-ext-hello\/web-client";/);
  assert.doesNotMatch(files["web/extensions.client.generated.ts"], /meta_0/);
});

test("the committed registries match extensions.json", async () => {
  const { extensions } = await readExtensionsFile(REPO);
  const infos = await Promise.all(extensions.map((e) => readPackage(REPO, e.package)));
  assert.deepEqual(await staleRegistries(REPO, infos), []);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd cli && node --import tsx --test test/extension-registry.test.ts`
Expected: FAIL, `Cannot find module '../src/extensions/registry.ts'`.

- [ ] **Step 3: Write `paths.ts` and `registry.ts`**

`cli/src/extensions/paths.ts`:

```ts
import path from "node:path";
import { fileURLToPath } from "node:url";

// The Semipress checkout: the folder holding extensions.json and the root
// package.json. SEMI_REPO_ROOT overrides it (tests).
export function repoRoot(): string {
  return process.env.SEMI_REPO_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
}
```

`cli/src/extensions/registry.ts`:

```ts
// cli/src/extensions/registry.ts
// Installed extensions: extensions.json lists them; this module reads their
// packages, checks they can live together, and writes the generated registry
// files each app imports. See docs/specs/2026-12-10-extensions-platform-design.md §1–§3.
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ID_RE, SUPPORTED_APIS, secretPrefix, type CliExtension, type ExtensionMeta } from "@semipress/extension-api";
import { ConfigError } from "../errors.js";

export const CORE_DIRECTIVES = ["prompt", "diagram", "subscribe", "series-list", "video"] as const;
export const PARTS = ["cli", "web", "web-client", "studio"] as const;
export type Part = (typeof PARTS)[number];

export const EXTENSIONS_FILE = "extensions.json";
export type InstalledEntry = { id: string; package: string };
export type ExtensionsFile = { extensions: InstalledEntry[] };

export async function readExtensionsFile(repoRoot: string): Promise<ExtensionsFile> {
  let raw: string;
  try {
    raw = await fs.readFile(path.join(repoRoot, EXTENSIONS_FILE), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { extensions: [] };
    throw err;
  }
  const data = JSON.parse(raw) as Partial<ExtensionsFile>;
  if (!Array.isArray(data?.extensions)) throw new ConfigError(`${EXTENSIONS_FILE} must hold { "extensions": [...] }.`);
  return { extensions: data.extensions };
}

export async function writeExtensionsFile(repoRoot: string, file: ExtensionsFile): Promise<void> {
  await fs.writeFile(path.join(repoRoot, EXTENSIONS_FILE), JSON.stringify(file, null, 2) + "\n");
}

export function packageDir(repoRoot: string, pkg: string): string {
  return path.join(repoRoot, "node_modules", ...pkg.split("/"));
}

export type PackageInfo = {
  id: string;
  api: number;
  name: string;
  version: string;
  dir: string;
  parts: Part[];
  exports: Record<string, unknown>;
};

export async function readPackage(repoRoot: string, pkg: string): Promise<PackageInfo> {
  const dir = packageDir(repoRoot, pkg);
  let json: Record<string, any>;
  try {
    json = JSON.parse(await fs.readFile(path.join(dir, "package.json"), "utf8"));
  } catch {
    throw new ConfigError(`Can't read ${pkg}'s package.json in ${dir}. Is it installed?`);
  }
  const field = json.semipress;
  if (!field || typeof field !== "object") {
    throw new ConfigError(`${pkg} isn't a Semipress extension: its package.json has no "semipress" field.`);
  }
  if (typeof field.id !== "string" || !ID_RE.test(field.id)) {
    throw new ConfigError(`${pkg} has an invalid extension id "${field.id}": use lowercase letters, digits and single hyphens.`);
  }
  if (!SUPPORTED_APIS.includes(field.api)) {
    throw new ConfigError(`${pkg} was built for extension API ${field.api}; this Semipress supports ${SUPPORTED_APIS.join(", ")}.`);
  }
  const exportsMap = json.exports && typeof json.exports === "object" ? (json.exports as Record<string, unknown>) : {};
  if (!("." in exportsMap)) throw new ConfigError(`${pkg} has no "." export (its extension metadata).`);
  const parts = PARTS.filter((p) => `./${p}` in exportsMap);
  return { id: field.id, api: field.api, name: pkg, version: String(json.version ?? ""), dir, parts, exports: exportsMap };
}

function exportFile(info: PackageInfo, subpath: string): string {
  const target = info.exports[subpath] as string | { import?: string; default?: string } | undefined;
  const file = typeof target === "string" ? target : (target?.import ?? target?.default);
  if (typeof file !== "string") throw new ConfigError(`${info.name}: can't resolve its "${subpath}" export.`);
  return path.join(info.dir, file);
}

async function importExport<T>(info: PackageInfo, subpath: string): Promise<T> {
  const mod = await import(pathToFileURL(exportFile(info, subpath)).href);
  return mod.default as T;
}

export type Loaded = { info: PackageInfo; meta: ExtensionMeta; cli?: CliExtension };

export async function loadForCli(info: PackageInfo): Promise<Loaded> {
  const meta = await importExport<ExtensionMeta>(info, ".");
  if (!meta || typeof meta.name !== "string") throw new ConfigError(`${info.name}'s "." export must default-export defineExtension({ name, ... }).`);
  const cli = info.parts.includes("cli") ? await importExport<CliExtension>(info, "./cli") : undefined;
  return { info, meta, cli };
}

// Everything that would make two installed extensions (or an extension and
// the core) step on each other. Throws on the first problem.
export function checkCompatible(all: Loaded[]): void {
  const ids = new Set<string>();
  const directives = new Map<string, string>(CORE_DIRECTIVES.map((name) => [name, "the core"]));
  for (const x of all) {
    if (ids.has(x.info.id)) throw new ConfigError(`Two installed extensions use the id "${x.info.id}".`);
    ids.add(x.info.id);
    const prefix = secretPrefix(x.info.id);
    for (const secret of x.meta.secrets ?? []) {
      if (!secret.name.startsWith(prefix)) {
        throw new ConfigError(`${x.info.name} declares the secret ${secret.name}; an extension's secrets must start with ${prefix}.`);
      }
    }
    for (const name of Object.keys(x.cli?.directives ?? {})) {
      const owner = directives.get(name);
      if (owner) throw new ConfigError(`${x.info.name} defines the directive ::${name}, which ${owner} already uses.`);
      directives.set(name, `the extension "${x.info.id}"`);
    }
  }
}

type AppRegistry = { file: string; type: "RegisteredExtension" | "RegisteredClientExtension"; parts: [string, string][] };

const APPS: AppRegistry[] = [
  { file: "cli/src/extensions.generated.ts", type: "RegisteredExtension", parts: [[".", "meta"], ["./cli", "cli"]] },
  { file: "web/extensions.generated.ts", type: "RegisteredExtension", parts: [[".", "meta"], ["./web", "web"]] },
  { file: "web/extensions.client.generated.ts", type: "RegisteredClientExtension", parts: [["./web-client", "webClient"]] },
  { file: "studio/extensions.generated.ts", type: "RegisteredExtension", parts: [[".", "meta"], ["./studio", "studio"]] },
];

const HEADER = "// Generated by `semi extension` from extensions.json. Do not edit.\n";

function generateOne(app: AppRegistry, infos: PackageInfo[]): string {
  const imports: string[] = [];
  const rows: string[] = [];
  infos.forEach((info, i) => {
    const fields = [`id: ${JSON.stringify(info.id)}`];
    if (app.type === "RegisteredExtension") fields.push(`package: ${JSON.stringify(info.name)}`);
    for (const [subpath, key] of app.parts) {
      if (subpath !== "." && !info.parts.includes(subpath.slice(2) as Part)) continue;
      const variable = `${key}_${i}`;
      const specifier = subpath === "." ? info.name : `${info.name}/${subpath.slice(2)}`;
      imports.push(`import ${variable} from ${JSON.stringify(specifier)};`);
      fields.push(`${key}: ${variable}`);
    }
    rows.push(`  { ${fields.join(", ")} },`);
  });
  return [
    HEADER,
    `import type { ${app.type} } from "@semipress/extension-api";`,
    ...imports,
    "",
    rows.length ? `export const extensions: ${app.type}[] = [\n${rows.join("\n")}\n];` : `export const extensions: ${app.type}[] = [];`,
    "",
  ].join("\n");
}

export function generateRegistries(infos: PackageInfo[]): { file: string; content: string }[] {
  return APPS.map((app) => ({ file: app.file, content: generateOne(app, infos) }));
}

export async function writeRegistries(repoRoot: string, infos: PackageInfo[]): Promise<void> {
  for (const { file, content } of generateRegistries(infos)) {
    const full = path.join(repoRoot, file);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content);
  }
}

/** Generated files whose contents don't match extensions.json. */
export async function staleRegistries(repoRoot: string, infos: PackageInfo[]): Promise<string[]> {
  const stale: string[] = [];
  for (const { file, content } of generateRegistries(infos)) {
    const current = await fs.readFile(path.join(repoRoot, file), "utf8").catch(() => null);
    if (current !== content) stale.push(file);
  }
  return stale;
}
```

- [ ] **Step 4: Generate the four empty registries**

Run:

```bash
cd /Users/arpit/semipress && node --import tsx -e '
import("./cli/src/extensions/registry.ts").then((r) => r.writeRegistries(process.cwd(), []))'
cat cli/src/extensions.generated.ts
```

Expected output:

```ts
// Generated by `semi extension` from extensions.json. Do not edit.

import type { RegisteredExtension } from "@semipress/extension-api";

export const extensions: RegisteredExtension[] = [];
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `cd cli && node --import tsx --test test/extension-registry.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 6: Commit**

```bash
git add cli/src/extensions cli/src/extensions.generated.ts web/extensions.generated.ts web/extensions.client.generated.ts studio/extensions.generated.ts cli/test/extension-registry.test.ts
git commit -s -m "feat(cli): read extension packages and generate registries

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `semi extension add | remove | list | regenerate`

**Files:**
- Create: `cli/src/extensions/site-entry.ts`, `cli/src/extensions/commands.ts`, `cli/test/extension-commands.test.ts`
- Modify: `cli/src/index.ts`

**Interfaces:**
- Consumes: Task 3's `readExtensionsFile`, `writeExtensionsFile`, `readPackage`, `loadForCli`, `checkCompatible`, `writeRegistries`, `staleRegistries`, `packageDir`; `repoRoot()`.
- Produces:
  - `addSiteEntry(siteYmlPath, id, exampleSettings?): Promise<boolean>`, `removeSiteEntry(siteYmlPath, id): Promise<boolean>`, `hasSiteEntry(siteYmlPath, id): Promise<boolean>`
  - `type Installer = { install(spec: string): Promise<string>; uninstall(pkg: string): Promise<void> }`, `npmInstaller(repoRoot): Installer`
  - `addExtension({ repoRoot, contentDir?, spec, installer }): Promise<AddResult>` where `AddResult = { id; package; secrets: SecretDecl[]; migrations: string[]; siteEntry: "added" | "exists" | "no-content-dir" }`
  - `removeExtension({ repoRoot, contentDir?, id, installer }): Promise<{ package: string; folder: string; tablePrefix: string; siteEntryRemoved: boolean }>`
  - `listExtensions({ repoRoot, contentDir? }): Promise<ListRow[]>` where `ListRow = { id; package; version; secrets: SecretDecl[]; migrations: string[]; siteEntry: boolean | null }`
  - `regenerate(repoRoot): Promise<void>`, `checkRegistries(repoRoot): Promise<string[]>`

- [ ] **Step 1: Write the failing tests**

`cli/test/extension-commands.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";
import { addExtension, checkRegistries, listExtensions, removeExtension, type Installer } from "../src/extensions/commands.ts";
import { addSiteEntry, removeSiteEntry } from "../src/extensions/site-entry.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXAMPLE = path.join(REPO, "packages", "example-extension");

const SITE = "# My site\nsite_title: Test   # short\nhero:\n  headline: H\n";

async function setup() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "semi-ext-cmd-"));
  await fs.mkdir(path.join(root, "node_modules"), { recursive: true });
  await fs.writeFile(path.join(root, "extensions.json"), '{ "extensions": [] }\n');
  const content = await fs.mkdtemp(path.join(os.tmpdir(), "semi-ext-content-"));
  await fs.writeFile(path.join(content, "site.yml"), SITE);
  const calls: string[] = [];
  // Installs by symlinking: spec "hello" → the example; "future" → a package built for API 2.
  const installer: Installer = {
    async install(spec) {
      calls.push(`install ${spec}`);
      if (spec === "hello") {
        await fs.symlink(EXAMPLE, path.join(root, "node_modules", "semipress-ext-hello"), "dir").catch(() => {});
        return "semipress-ext-hello";
      }
      const dir = path.join(root, "node_modules", "future");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "future", semipress: { id: "future", api: 2 }, exports: { ".": "./x.js" } }));
      return "future";
    },
    async uninstall(pkg) {
      calls.push(`uninstall ${pkg}`);
      await fs.rm(path.join(root, "node_modules", pkg), { recursive: true, force: true });
    },
  };
  return { root, content, installer, calls };
}

test("addSiteEntry keeps comments and adds the example settings as a comment", async () => {
  const { content } = await setup();
  const file = path.join(content, "site.yml");
  assert.equal(await addSiteEntry(file, "hello", "greeting: Hi"), true);
  assert.equal(await addSiteEntry(file, "hello", "greeting: Hi"), false);
  const raw = await fs.readFile(file, "utf8");
  assert.match(raw, /^# My site/);
  assert.match(raw, /site_title: Test {3}# short/);
  assert.match(raw, /#\s*greeting: Hi/);
  assert.deepEqual((yaml.load(raw) as any).extensions, { hello: { folder: "hello/" } });
  assert.equal(await removeSiteEntry(file, "hello"), true);
  assert.equal((yaml.load(await fs.readFile(file, "utf8")) as any).extensions, undefined);
});

test("add installs, records, generates and adds the site.yml entry", async () => {
  const { root, content, installer } = await setup();
  const result = await addExtension({ repoRoot: root, contentDir: content, spec: "hello", installer });
  assert.equal(result.id, "hello");
  assert.equal(result.siteEntry, "added");
  assert.deepEqual(result.secrets.map((s) => s.name), ["HELLO_API_KEY"]);
  assert.deepEqual(result.migrations.map((m) => path.basename(m)), ["0001_note.sql"]);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, "extensions.json"), "utf8")), {
    extensions: [{ id: "hello", package: "semipress-ext-hello" }],
  });
  assert.match(await fs.readFile(path.join(root, "cli/src/extensions.generated.ts"), "utf8"), /semipress-ext-hello\/cli/);
  assert.deepEqual(await checkRegistries(root), []);
  const rows = await listExtensions({ repoRoot: root, contentDir: content });
  assert.deepEqual(rows.map((r) => [r.id, r.version, r.siteEntry]), [["hello", "0.1.0", true]]);
});

test("adding an installed extension again fails and keeps it installed", async () => {
  const { root, content, installer, calls } = await setup();
  await addExtension({ repoRoot: root, contentDir: content, spec: "hello", installer });
  await assert.rejects(addExtension({ repoRoot: root, contentDir: content, spec: "hello", installer }), /already installed/);
  assert.ok(!calls.includes("uninstall semipress-ext-hello"));
});

test("a refused package is uninstalled and nothing else changes", async () => {
  const { root, content, installer, calls } = await setup();
  await assert.rejects(addExtension({ repoRoot: root, contentDir: content, spec: "future", installer }), /built for extension API 2/);
  assert.ok(calls.includes("uninstall future"));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, "extensions.json"), "utf8")), { extensions: [] });
  assert.equal(await fs.readFile(path.join(content, "site.yml"), "utf8"), SITE);
});

test("remove uninstalls, regenerates and removes the entry, leaving content alone", async () => {
  const { root, content, installer, calls } = await setup();
  await addExtension({ repoRoot: root, contentDir: content, spec: "hello", installer });
  await fs.mkdir(path.join(content, "hello"));
  await fs.writeFile(path.join(content, "hello", "a.md"), "A");
  const result = await removeExtension({ repoRoot: root, contentDir: content, id: "hello", installer });
  assert.equal(result.package, "semipress-ext-hello");
  assert.equal(result.tablePrefix, "ext_hello_");
  assert.equal(result.siteEntryRemoved, true);
  assert.ok(calls.includes("uninstall semipress-ext-hello"));
  assert.match(await fs.readFile(path.join(root, "cli/src/extensions.generated.ts"), "utf8"), /RegisteredExtension\[\] = \[\];/);
  assert.equal(await fs.readFile(path.join(content, "hello", "a.md"), "utf8"), "A");
  await assert.rejects(removeExtension({ repoRoot: root, contentDir: content, id: "hello", installer }), /isn't installed/);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd cli && node --import tsx --test test/extension-commands.test.ts`
Expected: FAIL, `Cannot find module '../src/extensions/commands.ts'`.

- [ ] **Step 3: Write `site-entry.ts`**

```ts
// cli/src/extensions/site-entry.ts
// Adds and removes an extension's entry in site.yml without disturbing the
// author's formatting or comments (the yaml package's Document API).
import fs from "node:fs/promises";
import { parseDocument, isMap, type YAMLMap } from "yaml";

export async function hasSiteEntry(siteYmlPath: string, id: string): Promise<boolean> {
  const doc = parseDocument(await fs.readFile(siteYmlPath, "utf8"));
  return doc.hasIn(["extensions", id]);
}

/** Returns false when site.yml already has an entry for the id. */
export async function addSiteEntry(siteYmlPath: string, id: string, exampleSettings?: string): Promise<boolean> {
  const doc = parseDocument(await fs.readFile(siteYmlPath, "utf8"));
  if (doc.hasIn(["extensions", id])) return false;
  if (!isMap(doc.get("extensions"))) doc.set("extensions", doc.createNode({}));
  const entry = doc.createNode({ folder: `${id}/` }) as YAMLMap;
  if (exampleSettings?.trim()) {
    const lines = ["settings:", ...exampleSettings.trimEnd().split("\n").map((l) => `  ${l}`)];
    entry.comment = lines.map((l) => ` ${l}`).join("\n");
  }
  (doc.get("extensions") as YAMLMap).set(id, entry);
  await fs.writeFile(siteYmlPath, doc.toString());
  return true;
}

/** Returns false when there was no entry. Drops `extensions` when it ends up empty. */
export async function removeSiteEntry(siteYmlPath: string, id: string): Promise<boolean> {
  const doc = parseDocument(await fs.readFile(siteYmlPath, "utf8"));
  if (!doc.hasIn(["extensions", id])) return false;
  doc.deleteIn(["extensions", id]);
  const rest = doc.get("extensions");
  if (isMap(rest) && rest.items.length === 0) doc.delete("extensions");
  await fs.writeFile(siteYmlPath, doc.toString());
  return true;
}
```

- [ ] **Step 4: Write `commands.ts`**

```ts
// cli/src/extensions/commands.ts
// `semi extension add|remove|list|regenerate`. See the design's §2.
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tablePrefix, type SecretDecl } from "@semipress/extension-api";
import { ConfigError } from "../errors.js";
import {
  checkCompatible,
  loadForCli,
  packageDir,
  readExtensionsFile,
  readPackage,
  staleRegistries,
  writeExtensionsFile,
  writeRegistries,
  type PackageInfo,
} from "./registry.js";
import { addSiteEntry, hasSiteEntry, removeSiteEntry } from "./site-entry.js";

const run = promisify(execFile);

export type Installer = { install(spec: string): Promise<string>; uninstall(pkg: string): Promise<void> };

async function rootDependencies(repoRoot: string): Promise<Record<string, string>> {
  const json = JSON.parse(await fs.readFile(path.join(repoRoot, "package.json"), "utf8"));
  return { ...(json.dependencies ?? {}) };
}

// Installs at the workspace root, so cli, web and studio all resolve it.
// The package's name is the dependency the install added.
export function npmInstaller(repoRoot: string): Installer {
  return {
    async install(spec) {
      const before = await rootDependencies(repoRoot);
      await run("npm", ["install", spec], { cwd: repoRoot });
      const after = await rootDependencies(repoRoot);
      const added = Object.keys(after).filter((name) => !(name in before));
      if (added.length === 1) return added[0];
      const same = Object.entries(after).find(([, value]) => value === spec || value.endsWith(spec));
      if (same) return same[0];
      throw new ConfigError(`Installed ${spec}, but couldn't tell which package it is. Add it with its package name, for example \`semi extension add semipress-ext-hello\`.`);
    },
    async uninstall(pkg) {
      await run("npm", ["uninstall", pkg], { cwd: repoRoot });
    },
  };
}

async function migrationsOf(info: PackageInfo): Promise<string[]> {
  const dir = path.join(info.dir, "migrations");
  const files = await fs.readdir(dir).catch(() => [] as string[]);
  return files.filter((f) => f.endsWith(".sql")).sort().map((f) => path.join(dir, f));
}

async function installedInfos(repoRoot: string): Promise<PackageInfo[]> {
  const { extensions } = await readExtensionsFile(repoRoot);
  return Promise.all(extensions.map((e) => readPackage(repoRoot, e.package)));
}

export type AddResult = {
  id: string;
  package: string;
  secrets: SecretDecl[];
  migrations: string[];
  siteEntry: "added" | "exists" | "no-content-dir";
};

export async function addExtension(opts: { repoRoot: string; contentDir?: string; spec: string; installer: Installer }): Promise<AddResult> {
  const { repoRoot, contentDir, spec, installer } = opts;
  const file = await readExtensionsFile(repoRoot);
  const pkg = await installer.install(spec);
  if (file.extensions.some((e) => e.package === pkg)) throw new ConfigError(`${pkg} is already installed.`);
  let info: PackageInfo;
  let meta: Awaited<ReturnType<typeof loadForCli>>["meta"];
  try {
    info = await readPackage(repoRoot, pkg);
    const owner = file.extensions.find((e) => e.id === info.id);
    if (owner) throw new ConfigError(`${owner.package} already uses the extension id "${info.id}".`);
    const others = await Promise.all(file.extensions.map(async (e) => loadForCli(await readPackage(repoRoot, e.package))));
    const loaded = await loadForCli(info);
    checkCompatible([...others, loaded]);
    meta = loaded.meta;
  } catch (err) {
    await installer.uninstall(pkg);
    throw err;
  }
  file.extensions.push({ id: info.id, package: pkg });
  await writeExtensionsFile(repoRoot, file);
  await writeRegistries(repoRoot, await installedInfos(repoRoot));
  let siteEntry: AddResult["siteEntry"] = "no-content-dir";
  if (contentDir) siteEntry = (await addSiteEntry(path.join(contentDir, "site.yml"), info.id, meta.exampleSettings)) ? "added" : "exists";
  return { id: info.id, package: pkg, secrets: meta.secrets ?? [], migrations: await migrationsOf(info), siteEntry };
}

export async function removeExtension(opts: { repoRoot: string; contentDir?: string; id: string; installer: Installer }) {
  const { repoRoot, contentDir, id, installer } = opts;
  const file = await readExtensionsFile(repoRoot);
  const entry = file.extensions.find((e) => e.id === id);
  if (!entry) throw new ConfigError(`The extension "${id}" isn't installed. Run \`semi extension list\` to see what is.`);
  await installer.uninstall(entry.package);
  file.extensions = file.extensions.filter((e) => e.id !== id);
  await writeExtensionsFile(repoRoot, file);
  await writeRegistries(repoRoot, await installedInfos(repoRoot));
  const siteEntryRemoved = contentDir ? await removeSiteEntry(path.join(contentDir, "site.yml"), id) : false;
  return { package: entry.package, folder: `${id}/`, tablePrefix: tablePrefix(id), siteEntryRemoved };
}

export type ListRow = {
  id: string;
  package: string;
  version: string;
  secrets: SecretDecl[];
  migrations: string[];
  siteEntry: boolean | null;
};

export async function listExtensions(opts: { repoRoot: string; contentDir?: string }): Promise<ListRow[]> {
  const rows: ListRow[] = [];
  for (const info of await installedInfos(opts.repoRoot)) {
    const { meta } = await loadForCli(info);
    rows.push({
      id: info.id,
      package: info.name,
      version: info.version,
      secrets: meta.secrets ?? [],
      migrations: await migrationsOf(info),
      siteEntry: opts.contentDir ? await hasSiteEntry(path.join(opts.contentDir, "site.yml"), info.id) : null,
    });
  }
  return rows;
}

export async function regenerate(repoRoot: string): Promise<void> {
  await writeRegistries(repoRoot, await installedInfos(repoRoot));
}

export async function checkRegistries(repoRoot: string): Promise<string[]> {
  return staleRegistries(repoRoot, await installedInfos(repoRoot));
}

export { packageDir };
```

- [ ] **Step 5: Wire the command into `cli/src/index.ts`**

Add to the imports:

```ts
import { addExtension, checkRegistries, listExtensions, npmInstaller, regenerate, removeExtension } from "./extensions/commands.js";
import { repoRoot } from "./extensions/paths.js";
```

and change the existing `import { classifyError, UsageError } from "./errors.js";` to `import { ConfigError, classifyError, UsageError } from "./errors.js";`.

In `TOP_LEVEL_HELP`, after the `studio` line, add:

```
  extension Install, remove and list extensions
```

Add after `SCHEMA_HELP`:

```ts
const EXTENSION_HELP = `semi extension — install, remove and list extensions

Usage:
  semi extension add <package> [--content-dir <path>] [--json]
  semi extension remove <id> [--content-dir <path>] [--json]
  semi extension list [--content-dir <path>] [--json] [--check]
  semi extension regenerate

<package> is anything npm installs: a package name, a Git URL or a local folder.
With --content-dir, add also adds the extension's entry to site.yml and remove takes it out.
--check fails if the generated registry files don't match extensions.json.

Example:
  semi extension add semipress-ext-hello --content-dir ~/my-publication

After add or remove: commit the Semipress folder, then redeploy your site.

Exit codes:
  0 success   2 usage error   4 config error (refused or out of date)`;

async function runExtension(args: string[]): Promise<void> {
  const { json, help, contentDir } = parseFlags(args);
  const [sub, target] = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--content-dir");
  if (help || !sub) {
    console.log(EXTENSION_HELP);
    return;
  }
  const root = repoRoot();
  const out = (value: unknown, text: string) => console.log(json ? JSON.stringify({ ok: true, command: `extension ${sub}`, ...(value as object) }) : text);
  if (sub === "add") {
    if (!target) throw new UsageError("Missing the package to add: semi extension add <package>");
    const r = await addExtension({ repoRoot: root, contentDir, spec: target, installer: npmInstaller(root) });
    const lines = [`Installed the extension "${r.id}" (${r.package}).`];
    if (r.siteEntry === "added") lines.push(`Added extensions.${r.id} to site.yml; edit its settings there.`);
    if (r.siteEntry === "no-content-dir") lines.push(`Turn it on in your content folder's site.yml:\n  extensions:\n    ${r.id}: {}`);
    if (r.secrets.length) lines.push(`Set these on your web host (and in web/.env.local to run it locally):\n${r.secrets.map((s) => `  ${s.name}${s.required ? "" : " (optional)"}: ${s.description}`).join("\n")}`);
    if (r.migrations.length) lines.push(`Apply these database migrations, in order, after Semipress's own:\n${r.migrations.map((m) => `  ${m}`).join("\n")}`);
    lines.push("Then commit this Semipress folder and redeploy your site.");
    out(r, lines.join("\n\n"));
    return;
  }
  if (sub === "remove") {
    if (!target) throw new UsageError("Missing the extension id: semi extension remove <id>");
    const r = await removeExtension({ repoRoot: root, contentDir, id: target, installer: npmInstaller(root) });
    out(r, [
      `Removed ${r.package}.`,
      r.siteEntryRemoved ? `Took extensions.${target} out of site.yml.` : `Take extensions.${target} out of your site.yml.`,
      `Its content folder (${r.folder}) and its database tables (${r.tablePrefix}*) were left as they are.`,
      "Commit this Semipress folder and redeploy your site.",
    ].join("\n"));
    return;
  }
  if (sub === "list") {
    if (args.includes("--check")) {
      const stale = await checkRegistries(root);
      if (stale.length) throw new ConfigError(`These generated files don't match extensions.json: ${stale.join(", ")}. Run \`semi extension regenerate\`.`);
    }
    const rows = await listExtensions({ repoRoot: root, contentDir });
    out({ extensions: rows }, rows.length
      ? rows.map((r) => `${r.id}  ${r.package}@${r.version}${r.siteEntry === false ? "  (not turned on in site.yml)" : ""}${r.secrets.length ? `\n  secrets: ${r.secrets.map((s) => s.name).join(", ")}` : ""}`).join("\n")
      : "No extensions installed.");
    return;
  }
  if (sub === "regenerate") {
    await regenerate(root);
    out({}, "Regenerated the extension registry files from extensions.json.");
    return;
  }
  throw new UsageError(`Unknown subcommand: semi extension ${sub}. Run \`semi extension --help\`.`);
}
```

In `main()`, before the final `throw`, add:

```ts
  if (command === "extension") {
    await runExtension(rest);
    return;
  }
```

- [ ] **Step 6: Run the tests, then the whole CLI suite**

Run: `cd cli && node --import tsx --test test/extension-commands.test.ts && npm test`
Expected: PASS; DB-gated tests skip.

Run: `cd /Users/arpit/semipress && npm run semi -- extension list --check`
Expected: `No extensions installed.`, exit code 0.

- [ ] **Step 7: Commit**

```bash
git add cli/src/extensions cli/src/index.ts cli/test/extension-commands.test.ts package-lock.json
git commit -s -m "feat(cli): semi extension add, remove, list and regenerate

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: `site.yml` entries and enabled extensions

**Files:**
- Create: `cli/src/extensions/runtime.ts`, `cli/test/extension-runtime.test.ts`
- Modify: `cli/src/sync/sync-site.ts` (type `SiteYml` and `parseSiteYml`)

**Interfaces:**
- Consumes: `RegisteredExtension`, `ID_RE` (Task 1).
- Produces:
  - `SiteYml.extensions?: Record<string, { folder?: string; settings?: unknown } | null>`
  - `CORE_FOLDERS: readonly string[]`
  - `type EnabledExtension = { id: string; ext: RegisteredExtension; folder: string; settings: unknown }` (`folder`: relative, `/` separators, trailing `/`)
  - `resolveEnabled(site: { extensions?: SiteYml["extensions"] }, siteYmlPath: string, installed: RegisteredExtension[]): EnabledExtension[]` (throws `ValidationError`)
  - `listFolderFiles(folderAbs): Promise<string[]>`

- [ ] **Step 1: Write the failing tests**

`cli/test/extension-runtime.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { settingsError, type RegisteredExtension } from "@semipress/extension-api";
import { listFolderFiles, resolveEnabled } from "../src/extensions/runtime.ts";
import { parseSiteYml } from "../src/sync/sync-site.ts";
import { ValidationError } from "../src/errors.ts";

const ext = (id: string, parseSettings?: (raw: unknown) => unknown): RegisteredExtension => ({ id, package: `ext-${id}`, meta: { name: id, parseSettings } });
const installed = [
  ext("hello", (raw) => {
    if (raw !== undefined && typeof (raw as any).greeting !== "string") throw settingsError("greeting", "expected a string");
    return { greeting: (raw as any)?.greeting ?? "Hello" };
  }),
  ext("other"),
];

test("parseSiteYml validates the extensions mapping", () => {
  const base = "site_title: T\nhero:\n  headline: H\n";
  assert.deepEqual(parseSiteYml(base + "extensions:\n  hello:\n    settings:\n      greeting: Hi\n", "site.yml").extensions, { hello: { settings: { greeting: "Hi" } } });
  assert.throws(() => parseSiteYml(base + "extensions: [hello]\n", "site.yml"), /Invalid "extensions"/);
  assert.throws(() => parseSiteYml(base + "extensions:\n  Bad_Id: {}\n", "site.yml"), /Invalid "extensions.Bad_Id"/);
  assert.throws(() => parseSiteYml(base + "extensions:\n  hello:\n    folder: 3\n", "site.yml"), /Invalid "extensions.hello.folder"/);
});

test("an entry with no settings gets the extension's defaults and folder <id>/", () => {
  const [e] = resolveEnabled({ extensions: { hello: null } }, "site.yml", installed);
  assert.deepEqual([e.id, e.folder, e.settings], ["hello", "hello/", { greeting: "Hello" }]);
});

test("settings errors name site.yml, the extension and the field", () => {
  assert.throws(
    () => resolveEnabled({ extensions: { hello: { settings: { greeting: 3 } } } }, "site.yml", installed),
    (err: Error) => err instanceof ValidationError && err.message === 'Invalid "extensions.hello.settings.greeting" in site.yml: expected a string',
  );
});

test("an entry for an extension that isn't installed fails", () => {
  assert.throws(() => resolveEnabled({ extensions: { missing: {} } }, "site.yml", installed), /enables the extension "missing", but it isn't installed/);
});

test("folders must stay inside the content folder, out of core folders and apart", () => {
  const folder = (f: string, id = "hello") => () => resolveEnabled({ extensions: { [id]: { folder: f } } }, "site.yml", installed);
  assert.equal(folder("notes")()[0].folder, "notes/");
  assert.equal(folder("a/b/")()[0].folder, "a/b/");
  assert.throws(folder("../x"), /must be a folder inside the content folder/);
  assert.throws(folder("/abs"), /must be a folder inside the content folder/);
  assert.throws(folder("."), /must be a folder inside the content folder/);
  assert.throws(folder("posts/hello"), /can't be inside posts\//);
  assert.throws(
    () => resolveEnabled({ extensions: { hello: { folder: "x" }, other: { folder: "x/y" } } }, "site.yml", installed),
    /"other" and "hello" both use the folder/,
  );
});

test("listFolderFiles lists files recursively, sorted, without dotfiles", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-folder-"));
  await fs.mkdir(path.join(dir, "sub"));
  for (const f of ["b.md", "a.md", ".hidden", "sub/c.md"]) await fs.writeFile(path.join(dir, f), "x");
  assert.deepEqual(await listFolderFiles(dir), ["a.md", "b.md", "sub/c.md"]);
  assert.deepEqual(await listFolderFiles(path.join(dir, "nope")), []);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd cli && node --import tsx --test test/extension-runtime.test.ts`
Expected: FAIL, `Cannot find module '../src/extensions/runtime.ts'`.

- [ ] **Step 3: Validate `extensions` in `parseSiteYml`**

In `cli/src/sync/sync-site.ts`, add the import `import { ID_RE } from "@semipress/extension-api";`, add to `type SiteYml`:

```ts
  extensions?: Record<string, { folder?: string; settings?: unknown } | null>;
```

and in `parseSiteYml`, just before `if (data.theme !== undefined)`:

```ts
  if (data.extensions !== undefined && data.extensions !== null) {
    const { extensions } = data;
    if (typeof extensions !== "object" || Array.isArray(extensions)) {
      throw invalid('"extensions" (a mapping of extension ids to their settings)');
    }
    for (const [id, entry] of Object.entries(extensions)) {
      if (!ID_RE.test(id)) throw invalid(`"extensions.${id}" (extension ids are lowercase letters, digits and hyphens)`);
      if (entry === null) continue;
      if (typeof entry !== "object" || Array.isArray(entry)) throw invalid(`"extensions.${id}" (a mapping with optional folder and settings)`);
      if (entry.folder !== undefined && typeof entry.folder !== "string") throw invalid(`"extensions.${id}.folder" (a folder path)`);
    }
  }
```

- [ ] **Step 4: Write `runtime.ts`**

```ts
// cli/src/extensions/runtime.ts
// Which installed extensions site.yml turns on, with their validated settings
// and content folders. See the design's §4.
import fs from "node:fs/promises";
import path from "node:path";
import type { RegisteredExtension } from "@semipress/extension-api";
import { ValidationError } from "../errors.js";

export const CORE_FOLDERS = ["posts", "pages", "series", "diagrams", "assets", "drafts"] as const;

export type EnabledExtension = { id: string; ext: RegisteredExtension; folder: string; settings: unknown };

type Entries = Record<string, { folder?: string; settings?: unknown } | null>;

function normalizeFolder(raw: string, id: string, siteYmlPath: string): string {
  const posix = path.posix.normalize(raw.replace(/\\/g, "/")).replace(/\/*$/, "/");
  if (posix.startsWith("/") || posix.startsWith("../") || posix === "./" || posix === "../") {
    throw new ValidationError(`"extensions.${id}.folder" in ${siteYmlPath} must be a folder inside the content folder, such as "${id}/"`);
  }
  const top = posix.split("/")[0];
  if ((CORE_FOLDERS as readonly string[]).includes(top)) {
    throw new ValidationError(`"extensions.${id}.folder" in ${siteYmlPath} can't be inside ${top}/, which Semipress itself uses`);
  }
  return posix;
}

export function resolveEnabled(site: { extensions?: Entries | null }, siteYmlPath: string, installed: RegisteredExtension[]): EnabledExtension[] {
  const enabled: EnabledExtension[] = [];
  for (const [id, entry] of Object.entries(site.extensions ?? {})) {
    const ext = installed.find((e) => e.id === id);
    if (!ext) {
      throw new ValidationError(
        `${siteYmlPath} enables the extension "${id}", but it isn't installed. Run \`semi extension add <package>\` in your Semipress folder, or remove extensions.${id} from site.yml.`,
      );
    }
    const folder = normalizeFolder(entry?.folder ?? `${id}/`, id, siteYmlPath);
    let settings: unknown = entry?.settings;
    try {
      if (ext.meta.parseSettings) settings = ext.meta.parseSettings(entry?.settings);
    } catch (err) {
      const e = err as Error & { field?: string };
      if (e?.name === "SettingsError") {
        throw new ValidationError(`Invalid "extensions.${id}.settings.${e.field}" in ${siteYmlPath}: ${e.message}`);
      }
      throw err;
    }
    for (const other of enabled) {
      if (folder.startsWith(other.folder) || other.folder.startsWith(folder)) {
        throw new ValidationError(`The extensions "${id}" and "${other.id}" both use the folder ${folder} in ${siteYmlPath}; give each its own folder.`);
      }
    }
    enabled.push({ id, ext, folder, settings });
  }
  return enabled;
}

/** Every file under a folder, relative with "/" separators, sorted; dotfiles skipped. */
export async function listFolderFiles(folderAbs: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string, prefix: string) {
    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(path.join(dir, entry.name), rel);
      else if (entry.isFile()) out.push(rel);
    }
  }
  await walk(folderAbs, "");
  return out.sort();
}
```

- [ ] **Step 5: Run the tests and the CLI suite**

Run: `cd cli && node --import tsx --test test/extension-runtime.test.ts && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add cli/src/extensions/runtime.ts cli/src/sync/sync-site.ts cli/test/extension-runtime.test.ts
git commit -s -m "feat(cli): validate site.yml extensions entries and settings

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Publishing extension settings and content

**Files:**
- Create: `supabase/migrations/0016_extension_setting.sql`, `cli/src/extensions/sync.ts`, `cli/test/extension-publish.test.ts`
- Modify: `cli/src/publish.ts`, `cli/src/index.ts` (`runPublish`), `studio/lib/publish-flow.ts` (`syncedItems`)

**Interfaces:**
- Consumes: Task 5's `resolveEnabled`, `listFolderFiles`, `EnabledExtension`; the CLI registry `extensions` from `cli/src/extensions.generated.ts`.
- Produces:
  - `syncExtensionSettings(sql, enabled, dryRun): Promise<PublishItem[]>` (slugs `<id>/settings`)
  - `runExtensionSync(sql, contentDir, enabled: EnabledExtension, dryRun, warn): Promise<PublishItem[]>` (slugs `<id>/<item slug>`, sources prefixed with the folder)
  - `PublishKind` gains `"extension"`; `PublishResult` gains `extensions: PublishItem[]` and `warnings: PublishWarning[]`; `type PublishWarning = { message: string; source?: string }`
  - `publishContent(contentDir, { dryRun, onItem?, installed? })`: `installed` overrides the generated registry (tests).

- [ ] **Step 1: Write the migration**

`supabase/migrations/0016_extension_setting.sql`:

```sql
-- 0016_extension_setting.sql
-- Settings of each extension site.yml turns on, synced by `semi publish`.
-- Readable by anyone, like site_setting: settings are not secret. Secrets
-- live only in the web host's environment.
create table extension_setting (
  extension_id text primary key,
  settings     jsonb,
  content_hash text not null,
  updated_at   timestamptz not null default now()
);

alter table extension_setting enable row level security;
create policy extension_setting_read_all on extension_setting for select using (true);
```

Apply it to the local test database: `$PSQL "$URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0016_extension_setting.sql`.

- [ ] **Step 2: Write the failing DB tests**

`cli/test/extension-publish.test.ts`:

```ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RegisteredExtension } from "@semipress/extension-api";
import helloMeta from "semipress-ext-hello";
import helloCli from "semipress-ext-hello/cli";
import { publishContent } from "../src/publish.ts";
import { closeSql, getSql } from "../src/db.ts";
import { ValidationError } from "../src/errors.ts";

// Writes rows: run only against a throwaway local Postgres (see the plan).
const RUN_DB_TESTS = Boolean(process.env.SUPABASE_DB_URL);
const MIGRATION = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "packages", "example-extension", "migrations", "0001_note.sql");

const hello: RegisteredExtension = { id: "hello", package: "semipress-ext-hello", meta: helloMeta, cli: helloCli };
const failing: RegisteredExtension = {
  id: "broken",
  package: "ext-broken",
  meta: { name: "Broken" },
  cli: {
    async sync(ctx) {
      await ctx.sql`insert into ext_hello_note (slug, body, content_hash) values ('from-broken', 'x', 'x')`;
      throw new Error("boom");
    },
  },
};

async function content(extensions: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-ext-publish-"));
  await fs.writeFile(path.join(dir, "site.yml"), `site_title: T\nhero:\n  headline: H\n${extensions}`);
  await fs.mkdir(path.join(dir, "hello"));
  await fs.writeFile(path.join(dir, "hello", "first.md"), "First note");
  await fs.writeFile(path.join(dir, "hello", "Not A Note.txt"), "x");
  return dir;
}

before(async () => {
  if (!RUN_DB_TESTS) return;
  const sql = getSql();
  await sql.unsafe("drop table if exists ext_hello_note");
  await sql.unsafe(await fs.readFile(MIGRATION, "utf8"));
  await sql`delete from extension_setting`;
});
after(closeSql);

test("a dry run lists settings and notes and writes nothing", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await content("extensions:\n  hello:\n    settings:\n      greeting: Hi\n");
  const result = await publishContent(dir, { dryRun: true, installed: [hello] });
  assert.deepEqual(result.extensions.map((i) => [i.slug, i.action]), [["hello/settings", "would-sync"], ["hello/first", "would-sync"]]);
  assert.deepEqual(result.extensions[1].sources, ["hello/first.md"]);
  assert.deepEqual(result.warnings, [{ message: "Skipped Not A Note.txt: notes are <slug>.md files at the top of the folder.", source: "hello/Not A Note.txt" }]);
  const sql = getSql();
  assert.equal((await sql`select count(*)::int as n from ext_hello_note`)[0].n, 0);
  assert.equal((await sql`select count(*)::int as n from extension_setting`)[0].n, 0);
});

test("publishing writes settings and notes; publishing again changes nothing", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await content("extensions:\n  hello:\n    settings:\n      greeting: Hi\n");
  const first = await publishContent(dir, { dryRun: false, installed: [hello] });
  assert.deepEqual(first.extensions.map((i) => i.action), ["synced", "synced"]);
  const sql = getSql();
  assert.deepEqual((await sql`select settings from extension_setting where extension_id = 'hello'`)[0].settings, { greeting: "Hi" });
  const again = await publishContent(dir, { dryRun: false, installed: [hello] });
  assert.deepEqual(again.extensions.map((i) => i.action), ["unchanged", "unchanged"]);
});

test("a failing extension sync rolls back its own writes and names the extension", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await content("extensions:\n  broken: {}\n");
  await assert.rejects(publishContent(dir, { dryRun: false, installed: [hello, failing] }), /The extension "broken": boom/);
  const sql = getSql();
  assert.equal((await sql`select count(*)::int as n from ext_hello_note where slug = 'from-broken'`)[0].n, 0);
});

test("an entry for an uninstalled extension stops the publish before anything syncs", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await content("extensions:\n  missing: {}\n");
  await assert.rejects(publishContent(dir, { dryRun: false, installed: [hello] }), (e: Error) => e instanceof ValidationError && /isn't installed/.test(e.message));
});

test("taking an entry out of site.yml removes its settings row", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await content("");
  const result = await publishContent(dir, { dryRun: true, installed: [hello] });
  assert.deepEqual(result.extensions.map((i) => [i.slug, i.action]), [["hello/settings", "would-remove"]]);
});
```

- [ ] **Step 3: Run them against the local database to see them fail**

Run: `cd cli && SUPABASE_DB_URL=$URL SUPABASE_URL=http://127.0.0.1:9 SUPABASE_SERVICE_ROLE_KEY=x node --import tsx --test test/extension-publish.test.ts`
Expected: FAIL (`result.extensions` is undefined).

- [ ] **Step 4: Write `sync.ts`**

```ts
// cli/src/extensions/sync.ts
// semi publish's extension steps: settings to extension_setting, then each
// extension's own sync inside its own transaction. See the design's §4–§5.
import path from "node:path";
import type { SyncItem } from "@semipress/extension-api";
import type { getSql } from "../db.js";
import { sha256 } from "../sync/shared.js";
import type { PublishItem } from "../publish.js";
import { listFolderFiles, type EnabledExtension } from "./runtime.js";

type Sql = ReturnType<typeof getSql>;

export async function syncExtensionSettings(sql: Sql, enabled: EnabledExtension[], dryRun: boolean): Promise<PublishItem[]> {
  const items: PublishItem[] = [];
  for (const e of enabled) {
    const value = e.settings ?? null;
    const hash = sha256(JSON.stringify(value));
    const slug = `${e.id}/settings`;
    const [row] = await sql`select content_hash from extension_setting where extension_id = ${e.id}`;
    if (row?.content_hash === hash) {
      items.push({ slug, action: "unchanged", sources: ["site.yml"] });
      continue;
    }
    if (!dryRun) {
      await sql`
        insert into extension_setting (extension_id, settings, content_hash) values (${e.id}, ${sql.json(value as never)}, ${hash})
        on conflict (extension_id) do update set settings = excluded.settings, content_hash = excluded.content_hash, updated_at = now()
      `;
    }
    items.push({ slug, action: dryRun ? "would-sync" : "synced", sources: ["site.yml"] });
  }
  const rows = await sql`select extension_id from extension_setting order by extension_id`;
  for (const { extension_id } of rows) {
    if (enabled.some((e) => e.id === extension_id)) continue;
    if (!dryRun) await sql`delete from extension_setting where extension_id = ${extension_id}`;
    items.push({ slug: `${extension_id}/settings`, action: dryRun ? "would-remove" : "removed", sources: [] });
  }
  return items;
}

class DryRunRollback extends Error {}

export async function runExtensionSync(
  sql: Sql,
  contentDir: string,
  e: EnabledExtension,
  dryRun: boolean,
  warn: (message: string, source?: string) => void,
): Promise<PublishItem[]> {
  const sync = e.ext.cli?.sync;
  if (!sync) return [];
  const folderAbs = path.join(contentDir, e.folder);
  const files = await listFolderFiles(folderAbs);
  let items: SyncItem[] = [];
  try {
    await sql.begin(async (tx) => {
      items = await sync({
        folder: folderAbs,
        files,
        settings: e.settings,
        sql: tx,
        dryRun,
        warn: (message, file) => warn(message, file ? path.posix.join(e.folder, file) : e.folder.replace(/\/$/, "")),
      });
      // A dry run never commits, even if the extension wrote something.
      if (dryRun) throw new DryRunRollback();
    });
  } catch (err) {
    if (!(err instanceof DryRunRollback)) {
      if (err instanceof Error) err.message = `The extension "${e.id}": ${err.message}`;
      throw err;
    }
  }
  return items.map((i) => ({ slug: `${e.id}/${i.slug}`, action: i.action, sources: i.sources.map((s) => path.posix.join(e.folder, s)) }));
}
```

- [ ] **Step 5: Wire it into `publishContent`**

In `cli/src/publish.ts`:

Add imports:

```ts
import type { RegisteredExtension } from "@semipress/extension-api";
import { extensions as installedExtensions } from "./extensions.generated.js";
import { resolveEnabled, type EnabledExtension } from "./extensions/runtime.js";
import { runExtensionSync, syncExtensionSettings } from "./extensions/sync.js";
```

Replace the types at the top with:

```ts
export type PublishKind = "series" | "site" | "extension" | "post" | "page";
// previousSlug: set when a post's slug changed; its old address redirects.
export type PublishItem = { slug: string; action: SyncAction; sources: string[]; previousSlug?: string };
export type PublishWarning = { message: string; source?: string };
export type PublishSummary = { synced: number; unchanged: number; wouldSync: number; removed: number; wouldRemove: number };
export type PublishResult = {
  series: PublishItem[];
  site: PublishItem[];
  extensions: PublishItem[];
  posts: PublishItem[];
  pages: PublishItem[];
  warnings: PublishWarning[];
  summary: PublishSummary;
};
```

Change the signature and the start of `publishContent`:

```ts
// Order matters: series first (posts reference them), then site.yml (its
// watermark feeds every diagram), then extensions (posts may use their
// directives), then posts, then pages. site.yml's extensions entries are
// validated before anything syncs.
export async function publishContent(
  contentDir: string,
  opts: { dryRun: boolean; onItem?: (kind: PublishKind, item: PublishItem) => void; installed?: RegisteredExtension[] },
): Promise<PublishResult> {
  const { dryRun, onItem } = opts;
  const installed = opts.installed ?? installedExtensions;
  const rel = (file: string) => path.relative(contentDir, file);
  const { posts, pages, series, siteYml } = await walkContent(contentDir);
  const result: PublishResult = { series: [], site: [], extensions: [], posts: [], pages: [], warnings: [], summary: summarize([]) };
  const warn = (message: string, source?: string) => result.warnings.push(source ? { message, source } : { message });
```

After the existing `named` helper is defined, add:

```ts
  const siteData = siteYml ? await named(async () => parseSiteYml(await fs.readFile(siteYml, "utf8"), siteYml)) : null;
  const enabled: EnabledExtension[] = siteData ? await named(async () => resolveEnabled(siteData, siteYml!, installed)) : [];
```

Replace the line `const watermark = siteYml ? await getWatermark(siteYml) : null;` with:

```ts
  const watermark = siteYml ? await getWatermark(siteYml) : null;
  const sql = getSql();
  // A Semipress with no extensions never touches extension_setting, so sites
  // keep publishing before migration 0016 is applied.
  if (enabled.length || installed.length) {
    for (const i of await syncExtensionSettings(sql, enabled, dryRun)) report("extension", result.extensions, i);
  }
  for (const e of enabled) {
    for (const i of await named(() => runExtensionSync(sql, contentDir, e, dryRun, warn))) report("extension", result.extensions, i);
  }
```

and the summary line with:

```ts
  result.summary = summarize([...result.series, ...result.site, ...result.extensions, ...result.posts, ...result.pages]);
```

- [ ] **Step 6: Print warnings in `semi publish`**

In `cli/src/index.ts` `runPublish`, after the `if (json) { ... return; }` block, before the summary `console.log`, add:

```ts
  for (const w of result.warnings) console.log(`Warning: ${w.source ? `${w.source}: ` : ""}${w.message}`);
```

(The JSON output already includes `warnings` and `extensions` via `...result`.)

- [ ] **Step 7: Count extension items in the Studio's publish commit**

In `studio/lib/publish-flow.ts`, change `syncedItems` to:

```ts
export function syncedItems(result: PublishResult): PublishItem[] {
  return [...result.series, ...result.site, ...result.extensions, ...result.posts, ...result.pages].filter((i) => i.action === "synced");
}
```

Then fix every other place that builds a `PublishResult` by hand. Find them with `grep -rn "pages: \[\]" cli studio --include=*.ts | grep -v node_modules` and add `extensions: [], warnings: []` to each (expected: `studio/lib/fake-publisher.ts` and test fixtures in `studio/test/`).

- [ ] **Step 8: Run the DB tests and both suites**

Run: `cd cli && SUPABASE_DB_URL=$URL SUPABASE_URL=http://127.0.0.1:9 SUPABASE_SERVICE_ROLE_KEY=x npm test`
Expected: PASS, including the 5 new tests and the existing DB tests.

Run: `cd ../studio && npm test`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add supabase/migrations/0016_extension_setting.sql cli/src studio/lib studio/test cli/test/extension-publish.test.ts
git commit -s -m "feat(cli): publish extension settings and run extension syncs in transactions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Extension directives, schema and the reserved `ext` slug

**Files:**
- Create: `cli/src/extensions/directives.ts`, `cli/src/extensions/load-runtime.ts`, `cli/test/extension-directives.test.ts`
- Modify: `cli/src/content/render-html.ts`, `cli/src/content/render-email.ts`, `cli/src/sync/sync-post.ts`, `cli/src/sync/sync-page.ts`, `cli/src/publish.ts`, `cli/src/sync/shared.ts`, `cli/src/schema.ts`, `cli/src/lib.ts`, `studio/lib/preview.ts`, `studio/lib/newsletter.ts`

**Interfaces:**
- Consumes: `EnabledExtension`, `resolveEnabled` (Task 5); `RegisteredExtension`, `DirectiveDef`, `DirectiveNode` (Task 1).
- Produces (from `cli/src/extensions/directives.ts`):
  - `type DirectiveRuntime = { enabled: Map<string, { id: string; def: DirectiveDef; settings: unknown }>; disabled: Map<string, string>; siteUrl: string | null }`
  - `buildDirectiveRuntime(enabled, installed, siteUrl): DirectiveRuntime`, `EMPTY_RUNTIME`
  - `extensionHtml(node, runtime): string | null` (null: not an extension directive)
  - `extensionEmailMarkdown(node, runtime): string | null | undefined` (undefined: not an extension directive)
  - `checkDirectives(tree, runtime, source, warn): void`
  - `directiveFingerprint(tree, runtime): string` (`""` when the tree uses no extension directive)
  - `loadDirectiveRuntime(contentDir, installed?): Promise<DirectiveRuntime>` from `cli/src/extensions/load-runtime.ts` (falls back to `EMPTY_RUNTIME` when site.yml is missing or invalid)
- `renderHtml(tree, diagramUrls, diagramDims?, directives?: DirectiveRuntime)`; `EmailOptions.directives?: DirectiveRuntime`; `syncPost`/`syncPage` opts gain `directives?: DirectiveRuntime` and `warn?: (message, source?) => void`.
- `getSchema().extensionDirectives: { name: string; extension: string; kind: "leaf" | "container" }[]`; `reservedSlugs` includes `"ext"`.

- [ ] **Step 1: Write the failing tests**

`cli/test/extension-directives.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { RegisteredExtension } from "@semipress/extension-api";
import helloMeta from "semipress-ext-hello";
import helloCli from "semipress-ext-hello/cli";
import { buildDirectiveRuntime, checkDirectives, directiveFingerprint } from "../src/extensions/directives.ts";
import { parseBody } from "../src/content/parse-markdown.ts";
import { renderHtml } from "../src/content/render-html.ts";
import { renderEmailHtml } from "../src/content/render-email.ts";
import { getSchema } from "../src/schema.ts";

const hello: RegisteredExtension = { id: "hello", package: "semipress-ext-hello", meta: helloMeta, cli: helloCli };
const boxed: RegisteredExtension = {
  id: "boxed",
  package: "ext-boxed",
  meta: { name: "Boxed" },
  cli: { directives: { box: { kind: "container", html: (_n, ctx) => `<aside class="box">${ctx.renderChildren()}</aside>`, email: () => null } } },
};
const enabledHello = (greeting = "Hi") => [{ id: "hello", ext: hello, folder: "hello/", settings: { greeting } }];

test("an enabled extension directive renders its HTML", () => {
  const runtime = buildDirectiveRuntime(enabledHello(), [hello], null);
  const html = renderHtml(parseBody('Before\n\n::greet{name="Ann"}\n'), new Map(), new Map(), runtime);
  assert.match(html, /<div data-semipress-widget="hello:greet"[^>]*><p class="hello-greet">Hi, Ann!<\/p><\/div>/);
});

test("a container directive can render its children", () => {
  const runtime = buildDirectiveRuntime([{ id: "boxed", ext: boxed, folder: "boxed/", settings: undefined }], [boxed], null);
  assert.match(renderHtml(parseBody(":::box\nInside **bold**\n:::\n"), new Map(), new Map(), runtime), /<aside class="box"><p>Inside <strong>bold<\/strong><\/p><\/aside>/);
});

test("a directive of an installed but disabled extension renders nothing and warns", () => {
  const runtime = buildDirectiveRuntime([], [hello], null);
  const tree = parseBody('::greet{name="Ann"}\n');
  assert.doesNotMatch(renderHtml(tree, new Map(), new Map(), runtime), /greet|Ann/);
  const warnings: string[] = [];
  checkDirectives(tree, runtime, "posts/a/post.md", (m, s) => warnings.push(`${s}: ${m}`));
  assert.deepEqual(warnings, ['posts/a/post.md: ::greet needs the extension "hello", which isn\'t turned on in site.yml, so it was left out.']);
});

test("checkDirectives reports an extension's own warnings", () => {
  const warnings: string[] = [];
  checkDirectives(parseBody("::greet\n"), buildDirectiveRuntime(enabledHello(), [hello], null), "pages/about.md", (m, s) => warnings.push(`${s}: ${m}`));
  assert.deepEqual(warnings, ['pages/about.md: ::greet has no name, so it greets "reader".']);
});

test("the email version uses the extension's Markdown fallback", () => {
  const html = renderEmailHtml({
    mode: "full",
    body: '::greet{name="Ann"}\n',
    summary: "",
    diagram: null,
    postUrl: "https://example.com/p/a",
    siteUrl: "https://example.com",
    siteTitle: "Example",
    diagramUrl: () => "",
    directives: buildDirectiveRuntime(enabledHello(), [hello], null),
  });
  assert.match(html, /<p>Hi, Ann!<\/p>/);
});

test("the fingerprint is empty without extension directives and follows settings", () => {
  const plain = parseBody("Just text\n");
  const used = parseBody('::greet{name="Ann"}\n');
  assert.equal(directiveFingerprint(plain, buildDirectiveRuntime(enabledHello(), [hello], null)), "");
  const a = directiveFingerprint(used, buildDirectiveRuntime(enabledHello("Hi"), [hello], null));
  const b = directiveFingerprint(used, buildDirectiveRuntime(enabledHello("Hey"), [hello], null));
  assert.notEqual(a, "");
  assert.notEqual(a, b);
});

test("ext is a reserved slug", () => {
  assert.ok(getSchema().reservedSlugs.includes("ext"));
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd cli && node --import tsx --test test/extension-directives.test.ts`
Expected: FAIL, `Cannot find module '../src/extensions/directives.ts'`.

- [ ] **Step 3: Write `directives.ts`**

```ts
// cli/src/extensions/directives.ts
// Extension directives in posts and pages: site HTML at publish time, the
// newsletter fallback, warnings, and a fingerprint so a settings change
// re-renders the posts that use them. See the design's §6.
import { unified } from "unified";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { visit } from "unist-util-visit";
import type { Root } from "mdast";
import type { DirectiveContext, DirectiveDef, DirectiveNode, RegisteredExtension } from "@semipress/extension-api";
import { sha256 } from "../sync/shared.js";
import type { EnabledExtension } from "./runtime.js";

export type DirectiveRuntime = {
  enabled: Map<string, { id: string; def: DirectiveDef; settings: unknown }>;
  /** Directive name → id of the installed extension that isn't turned on. */
  disabled: Map<string, string>;
  siteUrl: string | null;
};

export const EMPTY_RUNTIME: DirectiveRuntime = { enabled: new Map(), disabled: new Map(), siteUrl: null };

export function buildDirectiveRuntime(enabled: EnabledExtension[], installed: RegisteredExtension[], siteUrl: string | null): DirectiveRuntime {
  const runtime: DirectiveRuntime = { enabled: new Map(), disabled: new Map(), siteUrl };
  for (const ext of installed) {
    const on = enabled.find((e) => e.id === ext.id);
    for (const [name, def] of Object.entries(ext.cli?.directives ?? {})) {
      if (on) runtime.enabled.set(name, { id: ext.id, def, settings: on.settings });
      else runtime.disabled.set(name, ext.id);
    }
  }
  return runtime;
}

const isDirective = (node: any) => node?.type === "leafDirective" || node?.type === "containerDirective";

function toNode(node: any): DirectiveNode {
  return {
    name: node.name,
    kind: node.type === "containerDirective" ? "container" : "leaf",
    attributes: Object.fromEntries(Object.entries(node.attributes ?? {}).map(([k, v]) => [k, String(v ?? "")])),
    children: node.children ?? [],
  };
}

function context(node: any, entry: { settings: unknown }, runtime: DirectiveRuntime): DirectiveContext {
  return {
    settings: entry.settings,
    siteUrl: runtime.siteUrl,
    renderChildren: () => {
      const hast = unified().use(remarkRehype, { allowDangerousHtml: true }).runSync({ type: "root", children: node.children ?? [] } as Root);
      return unified().use(rehypeStringify, { allowDangerousHtml: true }).stringify(hast as any);
    },
  };
}

/** The HTML for an extension directive; "" for a disabled one; null if no extension owns it. */
export function extensionHtml(node: any, runtime: DirectiveRuntime): string | null {
  if (!isDirective(node)) return null;
  const entry = runtime.enabled.get(node.name);
  if (entry) return entry.def.html(toNode(node), context(node, entry, runtime));
  if (runtime.disabled.has(node.name)) return "";
  return null;
}

/** Markdown for the email, null to drop it, undefined if no extension owns it. */
export function extensionEmailMarkdown(node: any, runtime: DirectiveRuntime): string | null | undefined {
  if (!isDirective(node)) return undefined;
  const entry = runtime.enabled.get(node.name);
  if (entry) return entry.def.email(toNode(node), context(node, entry, runtime));
  if (runtime.disabled.has(node.name)) return null;
  return undefined;
}

export function checkDirectives(tree: Root, runtime: DirectiveRuntime, source: string, warn: (message: string, source?: string) => void): void {
  visit(tree, (node: any) => {
    if (!isDirective(node)) return;
    const entry = runtime.enabled.get(node.name);
    if (entry) {
      const message = entry.def.check?.(toNode(node), context(node, entry, runtime));
      if (message) warn(message, source);
      return;
    }
    const id = runtime.disabled.get(node.name);
    if (id) warn(`::${node.name} needs the extension "${id}", which isn't turned on in site.yml, so it was left out.`, source);
  });
}

export function directiveFingerprint(tree: Root, runtime: DirectiveRuntime): string {
  const parts = new Set<string>();
  visit(tree, (node: any) => {
    if (!isDirective(node)) return;
    const entry = runtime.enabled.get(node.name);
    if (entry) parts.add(`${entry.id}:${sha256(JSON.stringify(entry.settings ?? null))}`);
    else if (runtime.disabled.has(node.name)) parts.add(`${runtime.disabled.get(node.name)}:off`);
  });
  return [...parts].sort().join(",");
}
```

`cli/src/extensions/load-runtime.ts` (its own module: `directives.ts` is imported by `render-html.ts`, which `sync-site.ts` imports, so reading `site.yml` from `directives.ts` would make an import cycle):

```ts
import fs from "node:fs/promises";
import path from "node:path";
import type { RegisteredExtension } from "@semipress/extension-api";
import { parseSiteYml } from "../sync/sync-site.js";
import { extensions as installedExtensions } from "../extensions.generated.js";
import { resolveEnabled } from "./runtime.js";
import { buildDirectiveRuntime, EMPTY_RUNTIME, type DirectiveRuntime } from "./directives.js";

/** For the Studio's preview and newsletter copy: best effort, never throws. */
export async function loadDirectiveRuntime(contentDir: string, installed: RegisteredExtension[] = installedExtensions): Promise<DirectiveRuntime> {
  try {
    const siteYml = path.join(contentDir, "site.yml");
    const site = parseSiteYml(await fs.readFile(siteYml, "utf8"), siteYml);
    return buildDirectiveRuntime(resolveEnabled(site, "site.yml", installed), installed, site.site_url ?? null);
  } catch {
    return installed.length ? buildDirectiveRuntime([], installed, null) : EMPTY_RUNTIME;
  }
}
```

- [ ] **Step 4: Render extension directives in `render-html.ts`**

Add `import { extensionHtml, EMPTY_RUNTIME, type DirectiveRuntime } from "../extensions/directives.js";`. Give `inlineDirectives` a fourth parameter `directives: DirectiveRuntime` and, inside its `visit` callback after the existing `diagram` branch, add:

```ts
    if ((node.type === "leafDirective" || node.type === "containerDirective") && node.name !== "prompt" && node.name !== "diagram" && parent && index !== undefined) {
      const html = extensionHtml(node, directives);
      if (html !== null) (parent.children as any[])[index] = { type: "html", value: html };
    }
```

Change `renderHtml` to:

```ts
export function renderHtml(
  tree: Root,
  diagramUrls: Map<string, string>,
  diagramDims: Map<string, { width: number; height: number }> = new Map(),
  directives: DirectiveRuntime = EMPTY_RUNTIME,
): string {
  const clone: Root = structuredClone(tree);
  inlineDirectives(clone, diagramUrls, diagramDims, directives);
  const hast = unified().use(remarkRehype, { allowDangerousHtml: true }).use(rehypeSlug).runSync(clone);
  return unified().use(rehypeStringify, { allowDangerousHtml: true }).stringify(hast as any);
}
```

(Update the comment above `inlineDirectives` from "our two directive node types" to "core and extension directives".)

- [ ] **Step 5: Use the email fallback in `render-email.ts`**

Add `import { extensionEmailMarkdown, type DirectiveRuntime } from "../extensions/directives.js";`, add to `EmailOptions`:

```ts
  directives?: DirectiveRuntime; // extension directives' Markdown fallbacks
```

and in `toEmailNodes`, directly before the line `if (node.type === "containerDirective" || node.type === "leafDirective" || node.type === "textDirective") continue;`, add:

```ts
    if (opts.directives) {
      const markdown = extensionEmailMarkdown(node, opts.directives);
      if (markdown !== undefined) {
        if (markdown) out.push(...toEmailNodes(parseBody(markdown).children, opts));
        continue;
      }
    }
```

- [ ] **Step 6: Pass the runtime through syncing**

In `cli/src/sync/sync-post.ts`: add `import { checkDirectives, directiveFingerprint, EMPTY_RUNTIME, type DirectiveRuntime } from "../extensions/directives.js";`; add to the `opts` type `directives?: DirectiveRuntime; warn?: (message: string, source?: string) => void`. Right after `const tree = parseBody(body);` (line 69) add:

```ts
  const directives = opts.directives ?? EMPTY_RUNTIME;
  checkDirectives(tree, directives, path.relative(contentDir, filePath), opts.warn ?? (() => {}));
  const fingerprint = directiveFingerprint(tree, directives);
```

Change the `contentHash` computation to append the fingerprint only when there is one (so posts without extension directives keep their current hashes):

```ts
  const contentHash = sha256(
    raw + "\u0000" + diagramSrcs.map((s) => diagramFileHashes.get(s)!).join("\u0000") + (fingerprint ? "\u0000" + fingerprint : ""),
  );
```

and `const bodyHtml = renderHtml(tree, diagramUrls, diagramDims);` to `const bodyHtml = renderHtml(tree, diagramUrls, diagramDims, directives);`.

In `cli/src/sync/sync-page.ts`: add the same import; add the same two `opts` fields; replace `const contentHash = sha256(raw);` with:

```ts
  const tree = parseBody(body);
  const directives = opts.directives ?? EMPTY_RUNTIME;
  checkDirectives(tree, directives, path.relative(contentDir, filePath), opts.warn ?? (() => {}));
  const fingerprint = directiveFingerprint(tree, directives);
  const contentHash = fingerprint ? sha256(raw + "\u0000" + fingerprint) : sha256(raw);
```

remove the later `const tree = parseBody(body);`, and change `renderHtml(tree, new Map())` to `renderHtml(tree, new Map(), new Map(), directives)`.

In `cli/src/publish.ts`: add `import { buildDirectiveRuntime } from "./extensions/directives.js";`, after `enabled` is computed add:

```ts
  const directives = buildDirectiveRuntime(enabled, installed, siteData?.site_url ?? null);
```

and pass `directives, warn` in the options of both `syncPost(...)` and `syncPage(...)` calls.

- [ ] **Step 7: Reserve `ext` and list extension directives in the schema**

`cli/src/sync/shared.ts`: `export const RESERVED_SLUGS = new Set(["p", "series", "topics", "feed", "api", "go", "ext"]);`

`cli/src/schema.ts`: replace `const RESERVED_SLUGS = [...]` with `import { RESERVED_SLUGS } from "./sync/shared.js";` and use `reservedSlugs: [...RESERVED_SLUGS]`. Add `import { extensions as installedExtensions } from "./extensions.generated.js";`. Add to `ContentSchema`:

```ts
  extensionDirectives: { name: string; extension: string; kind: "leaf" | "container" }[];
```

and to the object `getSchema()` returns:

```ts
    extensionDirectives: installedExtensions.flatMap((e) =>
      Object.entries(e.cli?.directives ?? {}).map(([name, def]) => ({ name, extension: e.id, kind: def.kind })),
    ),
```

In `formatSchemaHuman`, after the loop over `schema.post.directives`, add:

```ts
  for (const d of schema.extensionDirectives) lines.push(`  ::${d.name} (${d.kind}, from the extension "${d.extension}"; needs extensions.${d.extension} in site.yml)`);
```

(Match the indentation the existing directive lines use.)

- [ ] **Step 8: Export for the Studio and use the runtime in preview and newsletter**

`cli/src/lib.ts`: add

```ts
export { resolveEnabled, listFolderFiles, CORE_FOLDERS, type EnabledExtension } from "./extensions/runtime.js";
export { buildDirectiveRuntime, EMPTY_RUNTIME, type DirectiveRuntime } from "./extensions/directives.js";
export { loadDirectiveRuntime } from "./extensions/load-runtime.js";
```

and add `type PublishWarning` to the existing `./publish.js` export line.

`studio/lib/preview.ts`: import `loadDirectiveRuntime` from `@semipress/cli/lib` and change the last line of `renderPreview` to:

```ts
  return renderHtml(tree, urls, new Map(), contentDir ? await loadDirectiveRuntime(contentDir) : undefined);
```

`studio/lib/newsletter.ts`: import `loadDirectiveRuntime`, and add `directives: await loadDirectiveRuntime(contentDir),` to the `renderEmailHtml({...})` options (`contentDir` is the function's content-folder parameter; check its name in the function signature).

- [ ] **Step 9: Run the tests and all suites**

Run: `cd cli && node --import tsx --test test/extension-directives.test.ts && SUPABASE_DB_URL=$URL SUPABASE_URL=http://127.0.0.1:9 SUPABASE_SERVICE_ROLE_KEY=x npm test && cd ../studio && npm test`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add cli/src cli/test/extension-directives.test.ts studio/lib
git commit -s -m "feat(cli): extension directives in posts, pages and the newsletter copy; reserve ext

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Site routes, secrets and widgets

**Files:**
- Create: `web/lib/extensions.ts`, `web/lib/extension-settings.ts`, `web/app/api/ext/[id]/[...path]/route.ts`, `web/app/ext/[id]/[...path]/page.tsx`, `web/components/post/widgets.tsx`, `web/test/extensions.test.ts`
- Modify: `web/next.config.ts`, `web/components/post/PostBody.tsx`

**Interfaces:**
- Consumes: `RegisteredExtension`, `RegisteredClientExtension`, `WebContext`, `HttpMethod`, `ExtensionPage`, `parseWidgetMarker`, `WidgetComponentProps` (Task 1); `web/extensions.generated.ts`, `web/extensions.client.generated.ts` (Task 3); `extension_setting` (Task 6).
- Produces (from `web/lib/extensions.ts`):
  - `type SettingsLookup = (id: string) => Promise<{ enabled: boolean; settings: unknown }>`
  - `missingSecrets(ext, env?): string[]`
  - `resolveTarget<T>(opts): Promise<Resolved<T>>`, `type Resolved<T> = { kind: "ok"; ctx: WebContext; target: T } | { kind: "not-found" } | { kind: "unavailable"; missing: string[] }`
  - `dispatchApi(opts): Promise<Response>`
  - `toSearchParams(record): URLSearchParams`
- `getExtensionSetting(id)` from `web/lib/extension-settings.ts`; `mountWidgets(container): () => void` from `web/components/post/widgets.tsx`.

- [ ] **Step 1: Write the failing tests**

`web/test/extensions.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { RegisteredExtension } from "@semipress/extension-api";
import { dispatchApi, missingSecrets, toSearchParams, type SettingsLookup } from "../lib/extensions.ts";

const ext: RegisteredExtension = {
  id: "hello",
  package: "semipress-ext-hello",
  meta: { name: "Hello", secrets: [{ name: "HELLO_API_KEY", required: true, description: "" }, { name: "HELLO_OPTIONAL", required: false, description: "" }] },
  web: {
    api: {
      greeting: { GET: (_req, ctx) => Response.json({ settings: ctx.settings, params: ctx.params, q: ctx.searchParams.get("q") }) },
      boom: { GET: () => { throw new Error("secret detail"); } },
    },
  },
};

const on: SettingsLookup = async () => ({ enabled: true, settings: { greeting: "Hi" } });
const off: SettingsLookup = async () => ({ enabled: false, settings: undefined });
const site = { siteTitle: "T", siteUrl: null };
const call = (path: string[], opts: { method?: "GET" | "POST"; lookup?: SettingsLookup; env?: Record<string, string>; id?: string } = {}) =>
  dispatchApi({
    registry: [ext],
    id: opts.id ?? "hello",
    path,
    method: opts.method ?? "GET",
    request: new Request("http://x/api/ext/hello/" + path.join("/") + "?q=1"),
    lookup: opts.lookup ?? on,
    site,
    supabase: {},
    env: opts.env ?? { HELLO_API_KEY: "k" },
  });

test("missingSecrets lists only required secrets that aren't set", () => {
  assert.deepEqual(missingSecrets(ext, {}), ["HELLO_API_KEY"]);
  assert.deepEqual(missingSecrets(ext, { HELLO_API_KEY: "k" }), []);
});

test("a route gets settings, the rest of the path and the query", async () => {
  const res = await call(["greeting", "a", "b"]);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { settings: { greeting: "Hi" }, params: ["a", "b"], q: "1" });
});

test("unknown extension, unknown route and a disabled extension are 404", async () => {
  assert.equal((await call(["greeting"], { id: "nope" })).status, 404);
  assert.equal((await call(["missing"])).status, 404);
  assert.equal((await call(["greeting"], { lookup: off })).status, 404);
});

test("a method the route doesn't handle is 405", async () => {
  assert.equal((await call(["greeting"], { method: "POST" })).status, 405);
});

test("a missing required secret is 503", async () => {
  const res = await call(["greeting"], { env: {} });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: "This feature is unavailable right now." });
});

test("a thrown error is a 500 without its details", async () => {
  const res = await call(["boom"]);
  assert.equal(res.status, 500);
  assert.doesNotMatch(await res.text(), /secret detail/);
});

test("toSearchParams keeps repeated keys", () => {
  assert.equal(toSearchParams({ a: "1", b: ["2", "3"], c: undefined }).toString(), "a=1&b=2&b=3");
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd web && node --import tsx --test test/extensions.test.ts`
Expected: FAIL, `Cannot find module '../lib/extensions.ts'`.

- [ ] **Step 3: Write `web/lib/extensions.ts`**

```ts
// web/lib/extensions.ts
// Finds an extension's route or page for a request and builds its context.
// Kept free of Next.js imports so it can be unit-tested. See the design's §7–§8.
import type { HttpMethod, RegisteredExtension, WebContext, WebExtension } from "@semipress/extension-api";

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
  return { kind: "ok", target, ctx: { settings, params, searchParams: opts.searchParams, site: opts.site, supabase: opts.supabase } };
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
    console.error(`Extension "${opts.id}" failed on ${opts.method} ${where}:`, err);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `cd web && node --import tsx --test test/extensions.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Settings lookup, routes and pages**

`web/lib/extension-settings.ts`:

```ts
import { cache } from "react";
import { getSupabaseClient } from "./supabase";

// An extension is on for this site when semi publish synced its settings row.
export const getExtensionSetting = cache(async (id: string): Promise<{ enabled: boolean; settings: unknown }> => {
  const { data, error } = await getSupabaseClient().from("extension_setting").select("settings").eq("extension_id", id).maybeSingle();
  if (error) throw error;
  return data ? { enabled: true, settings: (data as { settings: unknown }).settings } : { enabled: false, settings: undefined };
});
```

`web/app/api/ext/[id]/[...path]/route.ts`:

```ts
import type { HttpMethod } from "@semipress/extension-api";
import { extensions } from "@/extensions.generated";
import { dispatchApi } from "@/lib/extensions";
import { getExtensionSetting } from "@/lib/extension-settings";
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
  });
}

export const GET = (request: Request, params: Params) => handle("GET", request, params);
export const POST = (request: Request, params: Params) => handle("POST", request, params);
export const PUT = (request: Request, params: Params) => handle("PUT", request, params);
export const DELETE = (request: Request, params: Params) => handle("DELETE", request, params);
```

`web/app/ext/[id]/[...path]/page.tsx`:

```tsx
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import type { ExtensionPage } from "@semipress/extension-api";
import { extensions } from "@/extensions.generated";
import { resolveTarget, toSearchParams } from "@/lib/extensions";
import { getExtensionSetting } from "@/lib/extension-settings";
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
      pick: (web, key) => web.pages?.[key],
    }),
  };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { resolved } = await resolvePage(props);
  if (resolved.kind !== "ok" || !resolved.target.metadata) return {};
  return await resolved.target.metadata(resolved.ctx);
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
    console.error(`Extension "${id}" failed on /ext/${id}/${path.join("/")}:`, err);
    throw new Error("This page failed to load.");
  }
}
```

- [ ] **Step 6: Transpile extension packages**

`web/next.config.ts`:

```ts
import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

// Installed extensions (extensions.json at the repo root) may ship TypeScript
// source, so Next compiles them like local code.
function extensionPackages(): string[] {
  try {
    const file = JSON.parse(fs.readFileSync(path.join(process.cwd(), "..", "extensions.json"), "utf8"));
    return (file.extensions ?? []).map((e: { package: string }) => e.package);
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  transpilePackages: ["@semipress/extension-api", ...extensionPackages()],
  async rewrites() {
    // /p/<slug>.md is the post as plain Markdown. /p/[slug] owns that path, so
    // it's served by its own route, checked before the dynamic post page.
    return { beforeFiles: [{ source: "/p/:slug.md", destination: "/md/p/:slug" }], afterFiles: [], fallback: [] };
  },
  webpack(config) {
    // Extension sources may use NodeNext-style "./x.js" imports that point at .ts files.
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
};

export default nextConfig;
```

Make the same change in `studio/next.config.ts`: add the `fs`/`path` imports and `extensionPackages()`, and change `transpilePackages: ["@semipress/cli"]` to `transpilePackages: ["@semipress/cli", "@semipress/extension-api", ...extensionPackages()]`.

- [ ] **Step 7: Mount widgets in `PostBody`**

`web/components/post/widgets.tsx`:

```tsx
"use client";
import type { ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { parseWidgetMarker, type WidgetComponentProps } from "@semipress/extension-api";
import { extensions } from "@/extensions.client.generated";

// Replaces each directive widget's fallback with the extension's component.
// A marker whose extension isn't installed keeps its fallback.
export function mountWidgets(container: HTMLElement): () => void {
  const roots: Root[] = [];
  container.querySelectorAll<HTMLElement>("[data-semipress-widget]").forEach((el) => {
    const marker = parseWidgetMarker(el.dataset.semipressWidget ?? null, el.dataset.props ?? null);
    if (!marker) return;
    const widget = extensions.find((e) => e.id === marker.id)?.webClient?.widgets?.[marker.name] as ComponentType<WidgetComponentProps> | undefined;
    if (!widget) return;
    const Widget = widget;
    const root = createRoot(el);
    root.render(<Widget props={marker.props} />);
    roots.push(root);
  });
  return () => {
    // Unmount after React finishes the current render.
    for (const root of roots) setTimeout(() => root.unmount(), 0);
  };
}
```

In `web/components/post/PostBody.tsx`: add `import { mountWidgets } from "./widgets";`; inside the `useEffect`, right after `if (!container) return;`, add `const unmountWidgets = mountWidgets(container);`; and in the effect's returned cleanup function, add `unmountWidgets();` as its first line.

- [ ] **Step 8: Run the web tests and a production build**

Run: `cd web && npm test && npx tsc --noEmit -p tsconfig.json`
Expected: PASS; no type errors.

Run: `npx next build` only if `web/.env.local` points at a database that has migration 0016 applied; otherwise skip and note it in the task report (the build reads site settings at build time).

- [ ] **Step 9: Commit**

```bash
git add web studio/next.config.ts
git commit -s -m "feat(web): extension API routes, pages and directive widgets

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Studio panels

**Files:**
- Create: `studio/lib/extensions.ts`, `studio/lib/extension-files.ts`, `studio/lib/panel-ops.ts`, `studio/lib/panel-bridge.ts`, `studio/app/api/ext/route.ts`, `studio/app/api/ext/[id]/files/route.ts`, `studio/app/ext-assets/[id]/[...path]/route.ts`, `studio/app/ext/[id]/page.tsx`, `studio/components/ExtensionPanel.tsx`, `studio/test/extension-files.test.ts`, `studio/test/panel-bridge.test.ts`
- Modify: `studio/lib/auth.ts`, `studio/test/auth.test.ts`, `studio/components/SectionNav.tsx`

**Interfaces:**
- Consumes: `resolveEnabled`, `parseSiteYml` (`@semipress/cli/lib`); `RegisteredExtension`, `PanelReply` (Task 1); `studio/extensions.generated.ts`; `StudioError` (`studio/lib/errors.ts`, `new StudioError(message, status)`).
- Produces:
  - `extension-files.ts`: `MAX_WRITE_BYTES`, `resolveInside(root, rel): Promise<string>`, `listEntries(root, dir?)`, `readEntry(root, path, encoding?)`, `writeEntry(root, path, content, encoding?)`, `removeEntry(root, path)`; `type Entry = { path: string; type: "file" | "dir" }`
  - `extensions.ts`: `panelsFor(contentDir, registry?): Promise<{ id: string; label: string }[]>`, `panelFor(contentDir, id, registry?): Promise<PanelInfo>`, `type PanelInfo = { id; label; entryFile: string; assetsDir: string; allow: string[]; folderAbs: string; settings: unknown; theme: unknown }`
  - `panel-ops.ts`: `handlePanelOp(panel: Pick<PanelInfo, "folderAbs" | "settings" | "theme">, op: unknown, args: unknown): Promise<unknown>`
  - `panel-bridge.ts`: `bridgeMessage(data, call): Promise<PanelReply | null>`
  - `auth.ts`: GET/HEAD to `/ext-assets/...` allowed on a local host without the cookie.

- [ ] **Step 1: Write the failing tests**

`studio/test/extension-files.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MAX_WRITE_BYTES, listEntries, readEntry, removeEntry, resolveInside, writeEntry } from "../lib/extension-files.ts";
import { handlePanelOp } from "../lib/panel-ops.ts";
import { StudioError } from "../lib/errors.ts";

async function folder() {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "studio-ext-"));
  const root = path.join(parent, "hello");
  await fs.mkdir(root);
  await fs.writeFile(path.join(parent, "secret.txt"), "outside");
  return { parent, root };
}

const status = (code: number) => (err: unknown) => err instanceof StudioError && err.status === code;

test("paths must stay inside the folder", async () => {
  const { root } = await folder();
  assert.equal(await resolveInside(root, "a/b.md"), path.join(root, "a", "b.md"));
  for (const bad of ["/etc/passwd", "../secret.txt", "a/../../secret.txt", "a\\..\\..\\x", "a\0b", 3]) {
    await assert.rejects(resolveInside(root, bad), status(400), String(bad));
  }
});

test("a symlink that leads outside the folder is refused", async () => {
  const { parent, root } = await folder();
  await fs.symlink(parent, path.join(root, "escape"), "dir");
  await assert.rejects(resolveInside(root, "escape/secret.txt"), status(400));
  await assert.rejects(readEntry(root, "escape/secret.txt"), status(400));
});

test("write, list, read and remove", async () => {
  const { root } = await folder();
  await writeEntry(root, "notes/a.md", "Hello");
  await writeEntry(root, ".hidden", "x");
  assert.deepEqual(await listEntries(root), [{ path: "notes", type: "dir" }]);
  assert.deepEqual(await listEntries(root, "notes"), [{ path: "notes/a.md", type: "file" }]);
  assert.deepEqual(await readEntry(root, "notes/a.md"), { content: "Hello" });
  assert.deepEqual(await readEntry(root, "notes/a.md", "base64"), { content: Buffer.from("Hello").toString("base64") });
  await writeEntry(root, "img.bin", Buffer.from([1, 2, 3]).toString("base64"), "base64");
  assert.deepEqual([...(await fs.readFile(path.join(root, "img.bin")))], [1, 2, 3]);
  await removeEntry(root, "notes/a.md");
  await assert.rejects(readEntry(root, "notes/a.md"), status(404));
});

test("writes over 10 MB are refused", async () => {
  const { root } = await folder();
  await assert.rejects(writeEntry(root, "big.txt", "x".repeat(MAX_WRITE_BYTES + 1)), status(413));
});

test("handlePanelOp dispatches operations and returns context", async () => {
  const { root } = await folder();
  const panel = { folderAbs: root, settings: { greeting: "Hi" }, theme: { colors: {} } };
  await handlePanelOp(panel, "write", { path: "a.md", content: "A" });
  assert.deepEqual(await handlePanelOp(panel, "read", { path: "a.md" }), { content: "A" });
  assert.deepEqual(await handlePanelOp(panel, "list", {}), { entries: [{ path: "a.md", type: "file" }] });
  assert.deepEqual(await handlePanelOp(panel, "context", {}), { settings: { greeting: "Hi" }, theme: { colors: {} } });
  await assert.rejects(handlePanelOp(panel, "exec", {}), status(400));
  await assert.rejects(handlePanelOp(panel, "read", { path: "a.md", encoding: "latin1" }), status(400));
});
```

`studio/test/panel-bridge.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { bridgeMessage } from "../lib/panel-bridge.ts";

test("well-formed requests are answered with the call's result or error", async () => {
  const calls: unknown[] = [];
  const ok = await bridgeMessage({ id: "1", op: "read", args: { path: "a" } }, async (op, args) => {
    calls.push([op, args]);
    return { ok: true, result: { content: "A" } };
  });
  assert.deepEqual(ok, { id: "1", ok: true, result: { content: "A" } });
  assert.deepEqual(calls, [["read", { path: "a" }]]);
  const failed = await bridgeMessage({ id: "2", op: "read" }, async () => ({ ok: false, error: "Not found" }));
  assert.deepEqual(failed, { id: "2", ok: false, error: "Not found" });
});

test("malformed messages are ignored", async () => {
  const never = async () => {
    throw new Error("should not be called");
  };
  for (const data of [null, "x", { op: "read" }, { id: 1, op: "read" }, { id: "1" }]) {
    assert.equal(await bridgeMessage(data, never), null);
  }
});
```

Add to `studio/test/auth.test.ts`:

```ts
test("panel files can be fetched without the cookie, but only with GET", () => {
  assert.deepEqual(decideAccess(req({ url: `${BASE}/ext-assets/hello/index.html` }), "tok"), { kind: "allow" });
  assert.equal(decideAccess(req({ method: "POST", url: `${BASE}/ext-assets/hello/index.html`, origin: BASE }), "tok").kind, "deny");
  assert.equal(decideAccess(req({ url: `${BASE}/ext/hello` }), "tok").kind, "deny");
  assert.equal(decideAccess(req({ url: `${BASE}/ext-assets/hello/index.html`, host: "evil.com:80" }), "tok").kind, "deny");
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd studio && node --import tsx --test test/extension-files.test.ts test/panel-bridge.test.ts test/auth.test.ts`
Expected: FAIL (missing modules; the new auth test denies).

- [ ] **Step 3: Write `extension-files.ts`, `panel-ops.ts` and `panel-bridge.ts`**

`studio/lib/extension-files.ts`:

```ts
// studio/lib/extension-files.ts
// The file operations a Studio panel may run, confined to its extension's
// content folder. See the design's §10.
import fs from "node:fs/promises";
import path from "node:path";
import { StudioError } from "./errors";

export const MAX_WRITE_BYTES = 10 * 1024 * 1024;
export type Entry = { path: string; type: "file" | "dir" };
type Encoding = "utf8" | "base64";

const outside = (rel: string) => new StudioError(`"${rel}" must be a path inside the extension's folder.`, 400);

export async function resolveInside(root: string, rel: unknown): Promise<string> {
  if (typeof rel !== "string" || !rel) throw new StudioError("Expected a path.", 400);
  if (path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || rel.includes("\0")) throw outside(rel);
  if (rel.split(/[\\/]+/).includes("..")) throw outside(rel);
  const full = path.join(root, rel);
  await fs.mkdir(root, { recursive: true });
  const realRoot = await fs.realpath(root);
  // Follow symlinks on the deepest part of the path that exists.
  let probe = full;
  for (;;) {
    try {
      const real = await fs.realpath(probe);
      const relReal = path.relative(realRoot, real);
      if (relReal.startsWith("..") || path.isAbsolute(relReal)) throw outside(rel);
      break;
    } catch (err) {
      if (err instanceof StudioError) throw err;
      const parent = path.dirname(probe);
      if (parent === probe) break;
      probe = parent;
    }
  }
  return full;
}

function encodingOf(value: unknown): Encoding {
  if (value === undefined || value === "utf8" || value === "base64") return (value as Encoding) ?? "utf8";
  throw new StudioError('encoding must be "utf8" or "base64".', 400);
}

export async function listEntries(root: string, dir?: unknown): Promise<Entry[]> {
  const abs = dir === undefined || dir === "" ? root : await resolveInside(root, dir);
  const prefix = dir ? String(dir).replace(/\\/g, "/").replace(/\/+$/, "") : "";
  const entries = await fs.readdir(abs, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => !e.name.startsWith(".") && (e.isFile() || e.isDirectory()))
    .map((e): Entry => ({ path: prefix ? `${prefix}/${e.name}` : e.name, type: e.isDirectory() ? "dir" : "file" }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export async function readEntry(root: string, rel: unknown, encoding?: unknown): Promise<{ content: string }> {
  const full = await resolveInside(root, rel);
  const enc = encodingOf(encoding);
  try {
    return { content: (await fs.readFile(full)).toString(enc) };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") throw new StudioError(`${String(rel)} doesn't exist.`, 404);
    throw err;
  }
}

export async function writeEntry(root: string, rel: unknown, content: unknown, encoding?: unknown): Promise<{ path: string }> {
  const full = await resolveInside(root, rel);
  if (typeof content !== "string") throw new StudioError("Expected content as a string.", 400);
  const bytes = Buffer.from(content, encodingOf(encoding));
  if (bytes.length > MAX_WRITE_BYTES) throw new StudioError("That file is over 10 MB.", 413);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, bytes);
  return { path: String(rel) };
}

export async function removeEntry(root: string, rel: unknown): Promise<Record<string, never>> {
  const full = await resolveInside(root, rel);
  try {
    await fs.unlink(full);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") throw new StudioError(`${String(rel)} doesn't exist.`, 404);
    throw err;
  }
  return {};
}
```

`studio/lib/panel-ops.ts`:

```ts
import { StudioError } from "./errors";
import { listEntries, readEntry, removeEntry, writeEntry } from "./extension-files";

type Panel = { folderAbs: string; settings: unknown; theme: unknown };

export async function handlePanelOp(panel: Panel, op: unknown, rawArgs: unknown): Promise<unknown> {
  const args = (rawArgs && typeof rawArgs === "object" ? rawArgs : {}) as Record<string, unknown>;
  switch (op) {
    case "list":
      return { entries: await listEntries(panel.folderAbs, args.dir) };
    case "read":
      return readEntry(panel.folderAbs, args.path, args.encoding);
    case "write":
      return writeEntry(panel.folderAbs, args.path, args.content, args.encoding);
    case "remove":
      return removeEntry(panel.folderAbs, args.path);
    case "context":
      return { settings: panel.settings ?? null, theme: panel.theme ?? null };
    default:
      throw new StudioError(`Unknown panel operation "${String(op)}".`, 400);
  }
}
```

`studio/lib/panel-bridge.ts`:

```ts
import type { PanelReply } from "@semipress/extension-api";

export type PanelCall = (op: string, args: unknown) => Promise<{ ok: true; result: unknown } | { ok: false; error: string }>;

// Turns a panel's postMessage request into a reply. Returns null for anything
// that isn't a well-formed request, which the Studio then ignores.
export async function bridgeMessage(data: unknown, call: PanelCall): Promise<PanelReply | null> {
  if (!data || typeof data !== "object") return null;
  const { id, op, args } = data as Record<string, unknown>;
  if (typeof id !== "string" || typeof op !== "string") return null;
  const r = await call(op, args ?? {});
  return r.ok ? { id, ok: true, result: r.result } : { id, ok: false, error: r.error };
}
```

- [ ] **Step 4: Allow panel files without the cookie**

In `studio/lib/auth.ts`, after the host check (`if (!req.host || !LOCAL_HOST.test(req.host)) {...}`) and `const url = new URL(req.url);` (move that line up if needed), add:

```ts
  // A sandboxed panel iframe has no origin, so its requests for its own
  // script and style files carry no cookie. Those files are the extension
  // package's public assets; reading them is all this allows.
  if ((req.method === "GET" || req.method === "HEAD") && url.pathname.startsWith("/ext-assets/")) return { kind: "allow" };
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `cd studio && node --import tsx --test test/extension-files.test.ts test/panel-bridge.test.ts test/auth.test.ts`
Expected: PASS.

- [ ] **Step 6: Panel lookup, routes, page and nav**

`studio/lib/extensions.ts`:

```ts
// studio/lib/extensions.ts
// The panels of the extensions this content folder's site.yml turns on.
import fs from "node:fs/promises";
import path from "node:path";
import type { RegisteredExtension } from "@semipress/extension-api";
import { parseSiteYml, resolveEnabled } from "@semipress/cli/lib";
import { extensions } from "@/extensions.generated";
import { StudioError } from "./errors";

// The Studio runs from studio/, so the repo root (and node_modules) is one up.
const REPO_ROOT = path.resolve(process.cwd(), "..");

export type PanelInfo = {
  id: string;
  label: string;
  entryFile: string;
  assetsDir: string;
  allow: string[];
  folderAbs: string;
  settings: unknown;
  theme: unknown;
};

async function enabled(contentDir: string, registry: RegisteredExtension[]) {
  const siteYml = path.join(contentDir, "site.yml");
  const site = parseSiteYml(await fs.readFile(siteYml, "utf8"), siteYml);
  return { site, list: resolveEnabled(site, "site.yml", registry) };
}

export async function panelsFor(contentDir: string, registry: RegisteredExtension[] = extensions): Promise<{ id: string; label: string }[]> {
  try {
    const { list } = await enabled(contentDir, registry);
    return list.filter((e) => e.ext.studio?.panel).map((e) => ({ id: e.id, label: e.ext.studio!.panel!.label }));
  } catch {
    return [];
  }
}

export async function panelFor(contentDir: string, id: string, registry: RegisteredExtension[] = extensions): Promise<PanelInfo> {
  const { site, list } = await enabled(contentDir, registry);
  const e = list.find((x) => x.id === id);
  const panel = e?.ext.studio?.panel;
  if (!e || !panel) throw new StudioError(`No panel for the extension "${id}".`, 404);
  const packageDir = path.join(REPO_ROOT, "node_modules", ...e.ext.package.split("/"));
  return {
    id,
    label: panel.label,
    entryFile: path.posix.basename(panel.entry),
    assetsDir: path.join(packageDir, path.posix.dirname(panel.entry)),
    allow: panel.allow ?? [],
    folderAbs: path.join(contentDir, e.folder),
    settings: e.settings,
    theme: site.theme ?? null,
  };
}
```

`studio/app/api/ext/route.ts`:

```ts
import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { panelsFor } from "@/lib/extensions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ panels: await panelsFor(getContentDir()) });
}
```

`studio/app/api/ext/[id]/files/route.ts`:

```ts
import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { panelFor } from "@/lib/extensions";
import { handlePanelOp } from "@/lib/panel-ops";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { op, args } = (await request.json()) as { op?: unknown; args?: unknown };
    const panel = await panelFor(getContentDir(), id);
    return NextResponse.json({ result: await handlePanelOp(panel, op, args) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
```

`studio/app/ext-assets/[id]/[...path]/route.ts`:

```ts
import fs from "node:fs/promises";
import path from "node:path";
import { getContentDir } from "@/lib/config";
import { panelFor } from "@/lib/extensions";
import { resolveInside } from "@/lib/extension-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; path: string[] }> }) {
  try {
    const { id, path: parts } = await params;
    const panel = await panelFor(getContentDir(), id);
    const file = await resolveInside(panel.assetsDir, parts.join("/"));
    const body = await fs.readFile(file);
    return new Response(body, {
      headers: { "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "x-content-type-options": "nosniff" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
```

`studio/components/ExtensionPanel.tsx`:

```tsx
"use client";

import { useEffect, useRef } from "react";
import { bridgeMessage } from "@/lib/panel-bridge";

// Hosts an extension's panel in a sandboxed iframe (no same-origin access to
// the Studio) and answers its file requests through the Studio's API.
export function ExtensionPanel({ id, label, entryFile, allow }: { id: string; label: string; entryFile: string; allow: string[] }) {
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const target = frame.current?.contentWindow;
      if (!target || event.source !== target) return;
      const reply = await bridgeMessage(event.data, async (op, args) => {
        try {
          const res = await fetch(`/api/ext/${encodeURIComponent(id)}/files`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ op, args }),
          });
          const body = await res.json().catch(() => ({}));
          return res.ok ? { ok: true, result: body.result } : { ok: false, error: body.error?.message ?? res.statusText };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
      });
      // The sandboxed frame's origin is opaque, so "*" is the only target that reaches it.
      if (reply) target.postMessage(reply, "*");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [id]);

  const sandbox = ["allow-scripts", ...allow.filter((a) => a === "downloads" || a === "popups").map((a) => `allow-${a}`)].join(" ");
  return (
    <iframe
      ref={frame}
      title={label}
      src={`/ext-assets/${encodeURIComponent(id)}/${entryFile}`}
      sandbox={sandbox}
      className="block h-[calc(100vh-3.5rem)] w-full border-0 bg-white"
    />
  );
}
```

`studio/app/ext/[id]/page.tsx`:

```tsx
import { notFound } from "next/navigation";
import { getContentDir } from "@/lib/config";
import { panelFor } from "@/lib/extensions";
import { Header } from "@/components/Header";
import { ExtensionPanel } from "@/components/ExtensionPanel";

export const dynamic = "force-dynamic";

export default async function ExtensionPanelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const panel = await panelFor(getContentDir(), id).catch(() => null);
  if (!panel) notFound();
  return (
    <>
      <Header />
      <ExtensionPanel id={panel.id} label={panel.label} entryFile={panel.entryFile} allow={panel.allow} />
    </>
  );
}
```

In `studio/components/SectionNav.tsx`: import `useEffect, useState` from `react`; inside `SectionNav`, before `return`, add:

```tsx
  const [panels, setPanels] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    fetch("/api/ext")
      .then((res) => (res.ok ? res.json() : { panels: [] }))
      .then((body) => setPanels(body.panels ?? []))
      .catch(() => setPanels([]));
  }, []);
  const sections = [
    ...SECTIONS,
    ...panels.map((p) => ({ href: `/ext/${p.id}`, label: p.label, match: (path: string) => path.startsWith(`/ext/${p.id}`) })),
  ];
```

and map over `sections` instead of `SECTIONS`.

- [ ] **Step 7: Run the Studio suite and type-check**

Run: `cd studio && npm test && npx tsc --noEmit -p tsconfig.json`
Expected: PASS; no type errors.

- [ ] **Step 8: Commit**

```bash
git add studio
git commit -s -m "feat(studio): extension panels with a sandboxed file API

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Docs, a manual end-to-end check, and merge

**Files:**
- Modify: `documentation.md`, `roadmap.md`, `CLAUDE.md`, `docs/specs/2026-12-10-extensions-platform-design.md` (status line)

- [ ] **Step 1: Manual check with the example installed (then removed)**

Use a throwaway content folder, never the real one:

```bash
SCRATCH_CONTENT=$(mktemp -d) && printf 'site_title: T\nhero:\n  headline: H\n' > $SCRATCH_CONTENT/site.yml
mkdir -p $SCRATCH_CONTENT/hello && echo "First note" > $SCRATCH_CONTENT/hello/first.md
cd /Users/arpit/semipress
npm run semi -- extension add ./packages/example-extension --content-dir $SCRATCH_CONTENT
npm run semi -- extension list --content-dir $SCRATCH_CONTENT --check
```

Expected: `Installed the extension "hello" (semipress-ext-hello).`, the secret `HELLO_API_KEY`, the migration path; `list` shows `hello  semipress-ext-hello@0.1.0`.

Then, against the local test database (with the example's migration applied: `$PSQL "$URL" -f packages/example-extension/migrations/0001_note.sql`):

```bash
SUPABASE_DB_URL=$URL SUPABASE_URL=http://127.0.0.1:9 SUPABASE_SERVICE_ROLE_KEY=x npm run semi -- publish --content-dir $SCRATCH_CONTENT --dry-run
```

Expected: `extension: hello/settings (would sync)` and `extension: hello/first (would sync)`.

Then `npm run semi -- studio --content-dir $SCRATCH_CONTENT`, open the printed link, and check:
- a **Notes** item in the nav opens the panel;
- the panel lists `first.md`, opens it, and saves a new `second.md`, which appears in `$SCRATCH_CONTENT/hello/`;
- in the browser console, `fetch("/api/site")` from inside the panel frame fails (the frame can't reach the Studio API).

Then put everything back:

```bash
npm run semi -- extension remove hello --content-dir $SCRATCH_CONTENT
git status   # expected: no changes to extensions.json, package.json or the generated files
             # (if only package-lock.json changed, run: git checkout package-lock.json)
```

- [ ] **Step 2: Update the spec to match what was built**

In `docs/specs/2026-12-10-extensions-platform-design.md`: change the status line to `Status: v1 built (§1–§13). §14 designed, not built. Date: 2026-12-10.` and make these edits so the spec matches the build:
- §2: `remove` deletes the `site.yml` entry (Git keeps its old settings), and there is a fourth subcommand, `semi extension regenerate`; `list --check` names it as the fix.
- §6: `email` returns Markdown (the newsletter keeps only plain semantic HTML), and the post's content hash includes a fingerprint of the settings of each extension whose directives it uses, so changing those settings re-renders it.
- §7: extension pages are always dynamic in v1 (no per-page caching).
- §10: panel files are served from `/ext-assets/<id>/` and readable without the Studio cookie (GET only), because a sandboxed frame's requests carry no cookie.
- §12: the site and Studio checks are unit tests plus the manual check in this plan (the web e2e suite runs against a live database).

- [ ] **Step 3: `documentation.md`**

Add a section **Extensions** (after the Studio section) covering, in plain sentences with the `hello` example:
- what an extension is (a package that adds to the CLI, the site and the Studio) and that extensions are fully trusted: install only ones you trust;
- installing: `semi extension add <package> --content-dir <path>`, then apply its migrations after Semipress's own, set its secrets on the web host (and in `web/.env.local`), commit, redeploy; on Vercel, keep "Include files outside the root directory" on so the build sees `extensions.json`;
- `site.yml`: `extensions: { <id>: { folder, settings } }`; settings are public; the folder rules;
- what `semi publish` does with extensions (settings row, extension items, warnings);
- removing: `semi extension remove <id>` leaves content and tables;
- `semi extension list --check` in CI.

Add a section **Writing an extension**: the package shape (`semipress` field, the five exports), each part's API with the `hello` code as the example, directive widgets (`widgetHtml` and `widgets`), the panel protocol (operations, limits, `/ext-assets/`), naming rules (ids, `ext_<id>_` tables, `<ID>_` secrets), and testing an extension with `node:test`. Add `0016` to the migrations paragraph ("`0016` `extension_setting`").

- [ ] **Step 4: `roadmap.md` and `CLAUDE.md`**

`roadmap.md`, under **Extension points**, add:

```markdown
- **Extensions platform** (v1 built 2026-12-XX; design in
  `docs/specs/2026-12-10-extensions-platform-design.md`). Still to build, each
  with the first extension that needs it: Studio server handlers (§14a),
  top-level route prefixes (§14b), post-page slots (§14c), reader context and
  mail (§14d). Later: a `semi migrate` runner for core and extension
  migrations; extension buttons in the Studio editor; a Studio settings UI for
  extensions; members-only extension content; a registry; publishing
  `@semipress/extension-api` to npm (until then, extensions depend on it by
  Git URL or local path).
```

(Replace `2026-12-XX` with the merge date.)

`CLAUDE.md`: in the Content folder block, add `extensions` to the `site.yml` comment; in **URLs**, add `ext` to the reserved slugs and `/ext/<id>/...`, `/api/ext/<id>/...` to the route list; in **Extensions**, add one line: "Run `semi extension list --check` after touching `extensions.json` or the generated registries; never hand-edit `*.generated.ts`."

- [ ] **Step 5: Full test run**

Run:

```bash
cd /Users/arpit/semipress
npm test -w @semipress/extension-api && npm test -w semipress-ext-hello
cd cli && SUPABASE_DB_URL=$URL SUPABASE_URL=http://127.0.0.1:9 SUPABASE_SERVICE_ROLE_KEY=x npm test
cd ../web && npm test && cd ../studio && npm test
cd .. && npm run semi -- extension list --check
```

Expected: all PASS; `No extensions installed.`

- [ ] **Step 6: Commit, merge locally, push**

```bash
git add documentation.md roadmap.md CLAUDE.md docs/specs/2026-12-10-extensions-platform-design.md
git commit -s -m "docs: extensions platform v1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git fetch && git rebase origin/main
git checkout main && git pull --rebase && git merge --ff-only extensions-platform && git push origin main
```

Stop the local Postgres process. Tell the owner: apply migration `0016_extension_setting.sql` to the hosted database before installing the first extension. Until then nothing reads or writes `extension_setting` (`semi publish` skips the step when no extension is installed, and the site only queries it for `/api/ext/*` and `/ext/*`), so publishing and the site keep working.
