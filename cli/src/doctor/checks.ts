// cli/src/doctor/checks.ts
// The checks `semi doctor` runs. Each reports ok, warn, fail or skip with a
// plain-language detail and, unless ok, a fix. They never print a secret and
// never change anything. See docs/specs/2026-12-11-semi-doctor-design.md.
import fs from "node:fs/promises";
import path from "node:path";
import type { getSql } from "../db.js";
import { resolveEnabled } from "../extensions/runtime.js";
import { refName, type MigrationSource } from "../migrate/files.js";
import type { MigrationState } from "../migrate/run.js";
import { parseSiteYml } from "../sync/sync-site.js";
import { walkContent } from "../walk-content.js";
import { explainDbError } from "./explain.js";

export type Sql = ReturnType<typeof getSql>;
export type Status = "ok" | "warn" | "fail" | "skip";
export type CheckResult = { id: string; title: string; status: Status; detail: string; fix?: string };
export type DatabaseHandle = { sql: Sql; host: string; close(): Promise<void> };

/** Everything the checks touch outside themselves, so tests can fake it. */
export type Deps = {
  env: NodeJS.ProcessEnv;
  nodeVersion: string;
  repoRoot: string;
  exists(p: string): Promise<boolean>;
  readText(p: string): Promise<string | null>;
  run(cmd: string, args: string[]): Promise<{ ok: boolean; stdout: string }>;
  chromiumPath(): Promise<string | null>;
  openDatabase(url: string): Promise<DatabaseHandle>;
  apiStatus(url: string, key: string): Promise<number>;
  migrationSources(): Promise<MigrationSource[]>;
  describeMigrations(sql: Sql, sources: MigrationSource[]): Promise<MigrationState>;
  extensionsStale(): Promise<{ stale: string[]; installed: number }>;
};

const result = (id: string, title: string, status: Status, detail: string, fix?: string): CheckResult => ({ id, title, status, detail, ...(fix ? { fix } : {}) });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function checkNode(version: string): CheckResult {
  const [major, minor] = version.split(".").map(Number);
  const enough = major > 22 || (major === 22 && minor >= 9);
  return enough
    ? result("node", "Node.js", "ok", version)
    : result("node", "Node.js", "fail", `${version} is too old; Semipress needs 22.9 or newer.`, "Install the current version of Node.js from https://nodejs.org, then open a new terminal.");
}

export async function checkTool(
  id: string,
  title: string,
  run: Deps["run"],
  cmd: string,
  args: string[],
  purpose: string,
  installHint: string,
): Promise<CheckResult> {
  const out = await run(cmd, args);
  if (out.ok) return result(id, title, "ok", out.stdout.trim().split("\n")[0] || "Installed");
  return result(id, title, "warn", `Not installed. ${purpose}`, installHint);
}

export function checkChromium(executable: string | null): CheckResult {
  return executable
    ? result("chromium", "Chromium", "ok", "Installed")
    : result("chromium", "Chromium", "warn", "Not installed. Diagrams are rendered with it.", "npx playwright install chromium");
}

const CLI_VARS = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_DB_URL"] as const;
const isPlaceholder = (value: string) => /your-project-ref|your-password/i.test(value);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function checkCredentials(env: NodeJS.ProcessEnv, cliEnvExists: boolean): CheckResult {
  const missing = CLI_VARS.filter((n) => !env[n]?.trim());
  if (missing.length) {
    return result(
      "credentials",
      "Credentials",
      "fail",
      `Missing: ${missing.join(", ")}.`,
      cliEnvExists
        ? `Open cli/.env and fill in ${missing.join(", ")}. cli/.env.example says where to find each one.`
        : "Copy cli/.env.example to cli/.env, then fill in the values. The file says where to find each one.",
    );
  }
  const placeholders = CLI_VARS.filter((n) => isPlaceholder(env[n]!));
  if (placeholders.length) {
    return result("credentials", "Credentials", "fail", `${placeholders.join(", ")} ${placeholders.length === 1 ? "is" : "are"} still the example value.`, `Replace ${placeholders.length === 1 ? "it" : "them"} in cli/.env with the real value${placeholders.length === 1 ? "" : "s"} from your Supabase project.`);
  }
  try {
    const u = new URL(env.SUPABASE_URL!);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("not http");
    if (u.protocol === "http:" && !LOCAL_HOSTS.has(u.hostname)) {
      return result("credentials", "Credentials", "fail", "SUPABASE_URL starts with http://, so your service role key would travel unencrypted.", "Use the https:// address from Project Settings, then API.");
    }
  } catch {
    return result("credentials", "Credentials", "fail", "SUPABASE_URL isn't a web address.", "It should look like https://your-project-ref.supabase.co (Project Settings, then API).");
  }
  if (!/^postgres(ql)?:\/\//.test(env.SUPABASE_DB_URL!)) {
    return result("credentials", "Credentials", "fail", "SUPABASE_DB_URL isn't a database connection string.", "It should start with postgresql:// (Project Settings, then Database, then Connection string).");
  }
  if (/:\[[^\]]*\]@/.test(env.SUPABASE_DB_URL!)) {
    return result("credentials", "Credentials", "fail", "SUPABASE_DB_URL has square brackets around the password.", "Remove the [ ] and keep just the password (the dashboard's [YOUR-PASSWORD] is a placeholder to replace, brackets and all).");
  }
  try {
    new URL(env.SUPABASE_DB_URL!);
  } catch {
    return result(
      "credentials",
      "Credentials",
      "fail",
      "SUPABASE_DB_URL can't be read as a connection string.",
      "If your database password has characters like # / ? @ or %, either percent-encode them (# becomes %23) or reset the password in the Supabase dashboard to letters and digits only, then paste the connection string again.",
    );
  }
  return result("credentials", "Credentials", "ok", `${CLI_VARS.length} of ${CLI_VARS.length} variables set.`);
}

const SITE_VARS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] as const;

/** `text` is the contents of web/.env.local, or null if there is no such file. Only the names are looked at. */
export function checkSiteCredentials(text: string | null): CheckResult {
  const title = "Site credentials";
  if (text === null) {
    return result("site-credentials", title, "warn", "No web/.env.local. You need it to run the site on this computer; on a host these are host settings.", "Copy web/.env.example to web/.env.local and fill in the values.");
  }
  const set = new Set(
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .map((l) => l.replace(/^export\s+/, ""))
      .filter((l) => l && !l.startsWith("#") && /^[A-Z_]+=.+/.test(l) && !isPlaceholder(l))
      .map((l) => l.slice(0, l.indexOf("="))),
  );
  const missing = SITE_VARS.filter((n) => !set.has(n));
  return missing.length
    ? result("site-credentials", title, "warn", `Missing in web/.env.local: ${missing.join(", ")}.`, "Fill them in from web/.env.example. On a host, set them in the host's settings.")
    : result("site-credentials", title, "ok", `${SITE_VARS.length} of ${SITE_VARS.length} variables set (web/.env.local).`);
}

export async function checkDatabase(
  env: NodeJS.ProcessEnv,
  open: Deps["openDatabase"],
): Promise<{ result: CheckResult; handle: DatabaseHandle | null }> {
  const url = env.SUPABASE_DB_URL?.trim();
  if (!url) return { result: result("database", "Database", "skip", "Needs SUPABASE_DB_URL."), handle: null };
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return { result: result("database", "Database", "fail", "SUPABASE_DB_URL isn't a valid connection string.", "Copy it again from the Supabase dashboard. If your password has characters like # / ? @ or %, percent-encode them or reset the password to letters and digits."), handle: null };
  }
  try {
    const handle = await open(url);
    return { result: result("database", "Database", "ok", `Connected to ${host}.`), handle };
  } catch (err) {
    const why = explainDbError(err, host, url);
    return { result: result("database", "Database", "fail", why.detail, why.fix), handle: null };
  }
}

/** What kind of Supabase key this is, without ever showing it. */
export function keyKind(key: string): "service" | "anon" | "unknown" {
  if (key.startsWith("sb_publishable_")) return "anon";
  if (key.startsWith("sb_secret_")) return "service";
  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const role = (JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { role?: unknown }).role;
      if (role === "anon") return "anon";
      if (role === "service_role") return "service";
    } catch {
      // not a readable key: fall through
    }
  }
  return "unknown";
}

export async function checkApi(env: NodeJS.ProcessEnv, status: Deps["apiStatus"]): Promise<CheckResult> {
  const url = env.SUPABASE_URL?.trim();
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return result("api", "Supabase API", "skip", "Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  if (keyKind(key) === "anon") {
    return result("api", "Supabase API", "fail", "SUPABASE_SERVICE_ROLE_KEY holds the anon (public) key, not the service role key.", "In your Supabase project, open Project Settings, then API Keys, and copy the secret key (called service_role in older projects) instead.");
  }
  try {
    const code = await status(url, key);
    if (code >= 200 && code < 300) return result("api", "Supabase API", "ok", "Reachable, and the service role key is accepted.");
    if (code === 401 || code === 403) {
      return result("api", "Supabase API", "fail", "Supabase rejected the service role key.", "Copy the secret key again (Project Settings, then API Keys; called service_role in older projects) into SUPABASE_SERVICE_ROLE_KEY. It's the secret one, not the public one.");
    }
    if (code === 404) return result("api", "Supabase API", "fail", "Nothing answered at SUPABASE_URL.", "Check SUPABASE_URL against your project's URL (Project Settings, then API Keys, or the Connect button).");
    if (code >= 300 && code < 400) return result("api", "Supabase API", "warn", "SUPABASE_URL redirected somewhere else.", "Check SUPABASE_URL against your project's URL (Project Settings, then API Keys, or the Connect button).");
    return result("api", "Supabase API", "warn", `Supabase answered with status ${code}.`, "If your project is paused, restore it in the Supabase dashboard, then run this again.");
  } catch {
    return result("api", "Supabase API", "fail", "Couldn't reach SUPABASE_URL.", "Check the address and your internet connection. If your Supabase project is paused (free projects pause when unused), restore it in the dashboard.");
  }
}

export function checkMigrationState(handleOk: boolean, state: MigrationState | null): CheckResult {
  const title = "Migrations";
  if (!handleOk || !state) return result("migrations", title, "skip", "Needs a working database connection.");
  const names = (refs: MigrationState["pending"]) => refs.map(refName).join(", ");
  if (state.state === "empty") return result("migrations", title, "fail", "No Semipress tables yet.", "npm run semi -- migrate");
  if (state.state === "untracked") {
    return result("migrations", title, "warn", "The database was set up by hand and isn't tracked by `semi migrate` yet.", "npm run semi -- migrate --baseline");
  }
  if (state.state === "behind") {
    return result("migrations", title, "fail", `${plural(state.pending.length, "migration")} pending (${names(state.pending)}).`, "npm run semi -- migrate");
  }
  if (state.heldBack.length) {
    return result(
      "migrations",
      title,
      "warn",
      `Up to date, but ${plural(state.heldBack.length, "contract migration")} waiting (${names(state.heldBack)}).`,
      "After you deploy the site that no longer needs what it removes: npm run semi -- migrate --contract",
    );
  }
  if (state.warnings.length) {
    return result("migrations", title, "warn", state.warnings[0] + (state.warnings.length > 1 ? ` (and ${state.warnings.length - 1} more)` : ""), "Never edit a migration once it has been applied; add a new one instead.");
  }
  return result("migrations", title, "ok", `Up to date (${state.applied} applied).`);
}

export function checkExtensions(staleOrError: string[] | Error, installed: number): CheckResult {
  const title = "Extensions";
  if (staleOrError instanceof Error) {
    return result("extensions", title, "fail", staleOrError.message, "Run `npm install`, or `npm run semi -- extension regenerate` if the list changed.");
  }
  if (staleOrError.length) {
    return result("extensions", title, "fail", `The generated files don't match extensions.json (${staleOrError.join(", ")}).`, "npm run semi -- extension regenerate");
  }
  return result("extensions", title, "ok", installed === 0 ? "None installed." : `${installed} installed.`);
}

export async function checkContent(dir: string | undefined): Promise<CheckResult> {
  const title = "Content folder";
  if (!dir) return result("content", title, "skip", "Pass --content-dir <path> to check your content folder.");
  const abs = path.resolve(dir);
  if (!(await fs.stat(abs).catch(() => null))?.isDirectory()) {
    return result("content", title, "fail", `${abs} isn't a folder.`, "Check the path. It's the folder that holds site.yml, posts/ and pages/.");
  }
  let raw: string;
  try {
    raw = await fs.readFile(path.join(abs, "site.yml"), "utf8");
  } catch {
    return result("content", title, "fail", `No site.yml in ${abs}.`, "A content folder has a site.yml at its top. Is this the right folder?");
  }
  try {
    const site = parseSiteYml(raw, "site.yml");
    const { extensions } = await import("../extensions.generated.js");
    resolveEnabled(site, "site.yml", extensions);
  } catch (err) {
    if ((err as { code?: unknown })?.code === "ERR_MODULE_NOT_FOUND") {
      return result("content", title, "fail", `An installed extension can't be loaded: ${messageOf(err).split("\n")[0]}`, "Run `npm install`, or `npm run semi -- extension regenerate` if the list changed.");
    }
    return result("content", title, "fail", messageOf(err), "Fix what it names in site.yml.");
  }
  const { posts, pages, series } = await walkContent(abs);
  return result("content", title, "ok", `site.yml is valid. ${plural(posts.length, "post")}, ${plural(pages.length, "page")}, ${series.length} series.`);
}

export type Report = { checks: CheckResult[]; summary: Record<Status, number> };

// A check that blows up becomes a failed check, never a crash.
async function guarded(id: string, title: string, fn: () => Promise<CheckResult> | CheckResult): Promise<CheckResult> {
  try {
    return await fn();
  } catch (err) {
    return result(id, title, "fail", `This check couldn't run: ${messageOf(err)}`, "Show this message to your coding agent, or ask for help on GitHub Discussions.");
  }
}

/** Wait for a promise, but not forever. */
export function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000} seconds`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Last line of defence: no secret value survives in anything doctor prints. */
export function scrub(results: CheckResult[], env: NodeJS.ProcessEnv): CheckResult[] {
  const secrets = new Set<string>();
  const add = (v?: string) => v && v.length >= 6 && secrets.add(v);
  add(env.SUPABASE_SERVICE_ROLE_KEY?.trim());
  const dbUrl = env.SUPABASE_DB_URL?.trim();
  add(dbUrl);
  if (dbUrl) {
    try {
      const u = new URL(dbUrl);
      add(u.password);
      try {
        add(decodeURIComponent(u.password));
      } catch {
        // a literal % in the password: the raw form was added above
      }
    } catch {
      // not a URL: the whole string was added above
    }
    const inline = /^[a-z]+:\/\/[^:/@]+:([^@]*)@/i.exec(dbUrl)?.[1];
    add(inline);
  }
  const clean = (text?: string) => (text === undefined ? text : [...secrets].reduce((t, s) => t.split(s).join("<hidden>"), text));
  return results.map((r) => ({ ...r, detail: clean(r.detail)!, ...(r.fix ? { fix: clean(r.fix)! } : {}) }));
}

export async function runDoctor(deps: Deps, opts: { contentDir?: string }): Promise<Report> {
  const checks: CheckResult[] = [];
  const claude = deps.env.STUDIO_CLAUDE_BIN || "claude";
  checks.push(await guarded("node", "Node.js", () => checkNode(deps.nodeVersion)));
  checks.push(await guarded("git", "Git", () => checkTool("git", "Git", deps.run, "git", ["--version"], "The Studio needs it to commit and push.", "Install Git from https://git-scm.com")));
  checks.push(await guarded("chromium", "Chromium", async () => checkChromium(await deps.chromiumPath())));
  checks.push(await guarded("claude", "Claude Code", () => checkTool("claude", "Claude Code", deps.run, claude, ["--version"], "The Studio's Suggest metadata and Make diagram use it.", "Install Claude Code from https://claude.com/claude-code (optional)")));

  const cliEnvExists = await deps.exists(path.join(deps.repoRoot, "cli", ".env")).catch(() => false);
  const credentials = await guarded("credentials", "Credentials", () => checkCredentials(deps.env, cliEnvExists));
  checks.push(credentials);
  checks.push(await guarded("site-credentials", "Site credentials", async () => checkSiteCredentials(await deps.readText(path.join(deps.repoRoot, "web", ".env.local")))));

  let handle: DatabaseHandle | null = null;
  if (credentials.status === "fail") {
    const why = "Needs working credentials (see above).";
    checks.push(result("database", "Database", "skip", why), result("api", "Supabase API", "skip", why), result("migrations", "Migrations", "skip", why));
  } else {
    const db = await checkDatabase(deps.env, deps.openDatabase).catch((err): { result: CheckResult; handle: null } => ({ result: result("database", "Database", "fail", `This check couldn't run: ${messageOf(err)}`), handle: null }));
    handle = db.handle;
    checks.push(db.result);
    checks.push(await guarded("api", "Supabase API", () => checkApi(deps.env, deps.apiStatus)));
    checks.push(
      await guarded("migrations", "Migrations", async () => {
        if (!handle) return checkMigrationState(false, null);
        return checkMigrationState(true, await withTimeout(deps.describeMigrations(handle.sql, await deps.migrationSources()), 8000, "Reading the migration state"));
      }),
    );
  }
  try {
    await handle?.close();
  } catch {
    // closing is best-effort
  }

  checks.push(
    await guarded("extensions", "Extensions", async () => {
      try {
        const { stale, installed } = await deps.extensionsStale();
        return checkExtensions(stale, installed);
      } catch (err) {
        return checkExtensions(err instanceof Error ? err : new Error(String(err)), 0);
      }
    }),
  );
  checks.push(await guarded("content", "Content folder", () => checkContent(opts.contentDir)));

  const clean = scrub(checks, deps.env);
  const summary: Record<Status, number> = { ok: 0, warn: 0, fail: 0, skip: 0 };
  for (const c of clean) summary[c.status]++;
  return { checks: clean, summary };
}
