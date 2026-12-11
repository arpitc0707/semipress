import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { explainDbError, redact } from "../src/doctor/explain.ts";
import {
  checkApi, checkChromium, checkContent, checkCredentials, checkDatabase, checkExtensions, checkNode,
  checkSiteCredentials, checkTool, keyKind, runDoctor, scrub, withTimeout, type Deps,
} from "../src/doctor/checks.ts";
import { formatDoctor, doctorJson } from "../src/doctor/command.ts";

const SECRET_KEY = "eyJsupersecretservicekey";
const SECRET_PASSWORD = "p4ssw0rd-secret";
const GOOD_ENV = {
  SUPABASE_URL: "https://abcd1234.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: SECRET_KEY,
  SUPABASE_DB_URL: `postgresql://postgres:${SECRET_PASSWORD}@db.abcd1234.supabase.co:5432/postgres`,
};

test("Node.js: fails below 22.9, passes from it", () => {
  assert.equal(checkNode("24.15.0").status, "ok");
  assert.equal(checkNode("22.9.0").status, "ok");
  const old = checkNode("20.11.1");
  assert.equal(old.status, "fail");
  assert.match(old.fix ?? "", /nodejs\.org/);
});

test("tools: a missing Git or Claude Code is a warning that says what it's for", async () => {
  const have = await checkTool("git", "Git", async () => ({ ok: true, stdout: "git version 2.45.0\n" }), "git", ["--version"], "The Studio needs it.", "Install Git.");
  assert.deepEqual([have.status, have.detail], ["ok", "git version 2.45.0"]);
  const missing = await checkTool("git", "Git", async () => ({ ok: false, stdout: "" }), "git", ["--version"], "The Studio needs it to commit and push.", "Install Git.");
  assert.equal(missing.status, "warn");
  assert.match(missing.detail, /Not installed/);
  assert.match(missing.detail, /commit and push/);
});

test("Chromium: a warning with the install command when it's missing", () => {
  assert.equal(checkChromium("/x/chromium").status, "ok");
  const missing = checkChromium(null);
  assert.equal(missing.status, "warn");
  assert.equal(missing.fix, "npx playwright install chromium");
});

test("credentials: all three set is fine, and no value ever appears in the result", () => {
  const ok = checkCredentials(GOOD_ENV, true);
  assert.equal(ok.status, "ok");
  assert.match(ok.detail, /3 of 3/);
  assert.ok(!JSON.stringify(ok).includes(SECRET_KEY));
  assert.ok(!JSON.stringify(ok).includes(SECRET_PASSWORD));
});

test("credentials: missing ones are named, with a fix that depends on whether cli/.env exists", () => {
  const noFile = checkCredentials({}, false);
  assert.equal(noFile.status, "fail");
  assert.match(noFile.detail, /SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL/);
  assert.match(noFile.fix ?? "", /Copy cli\/\.env\.example to cli\/\.env/);
  const withFile = checkCredentials({ SUPABASE_URL: GOOD_ENV.SUPABASE_URL }, true);
  assert.match(withFile.detail, /SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL/);
  assert.match(withFile.fix ?? "", /Open cli\/\.env/);
});

test("credentials: example values and wrongly shaped values fail without being shown", () => {
  const placeholder = checkCredentials({ ...GOOD_ENV, SUPABASE_URL: "https://your-project-ref.supabase.co", SUPABASE_DB_URL: "postgresql://postgres:your-password@db.your-project-ref.supabase.co:5432/postgres" }, true);
  assert.equal(placeholder.status, "fail");
  assert.match(placeholder.detail, /still the example value/);
  assert.match(placeholder.detail, /SUPABASE_URL/);
  assert.match(placeholder.fix ?? "", /Replace them in cli\/\.env with the real values/);
  const shape = checkCredentials({ ...GOOD_ENV, SUPABASE_DB_URL: "mysql://x" }, true);
  assert.equal(shape.status, "fail");
  assert.match(shape.detail, /SUPABASE_DB_URL/);
  assert.match(shape.fix ?? "", /postgresql:\/\//);
  const badUrl = checkCredentials({ ...GOOD_ENV, SUPABASE_URL: "abcd1234" }, true);
  assert.equal(badUrl.status, "fail");
  assert.ok(!JSON.stringify([placeholder, shape, badUrl]).includes(SECRET_PASSWORD));
});

test("site credentials: only names in web/.env.local count, and it is only a warning", () => {
  assert.equal(checkSiteCredentials("NEXT_PUBLIC_SUPABASE_URL=https://a.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=abc\n").status, "ok");
  const partial = checkSiteCredentials("# a comment\nNEXT_PUBLIC_SUPABASE_URL=https://a.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=\n");
  assert.equal(partial.status, "warn");
  assert.match(partial.detail, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  const none = checkSiteCredentials(null);
  assert.equal(none.status, "warn");
  assert.match(none.fix ?? "", /web\/\.env\.example/);
});

const dbError = (code: string, message = "boom") => Object.assign(new Error(message), { code });

test("database errors are explained in plain words", () => {
  const host = "db.abcd1234.supabase.co";
  assert.match(explainDbError(dbError("28P01", "password authentication failed for user postgres"), host, GOOD_ENV.SUPABASE_DB_URL).detail, /password/);
  assert.match(explainDbError(dbError("XX000", "Tenant or user not found"), "aws-0-eu.pooler.supabase.com", "postgresql://postgres.abc:pw@aws-0-eu.pooler.supabase.com:6543/postgres").detail, /user or project/);
  assert.match(explainDbError(dbError("3D000", 'database "nope" does not exist'), host, GOOD_ENV.SUPABASE_DB_URL).detail, /database name/);
  const dns = explainDbError(dbError("ENOTFOUND"), host, GOOD_ENV.SUPABASE_DB_URL);
  assert.match(dns.fix, /Session pooler/);
  assert.match(explainDbError(dbError("ENOTFOUND"), "example.org", "postgresql://u:p@example.org/db").fix, /host name/);
  for (const code of ["ECONNREFUSED", "ETIMEDOUT", "CONNECT_TIMEOUT", "EHOSTUNREACH"]) {
    assert.match(explainDbError(dbError(code), host, GOOD_ENV.SUPABASE_DB_URL).fix, /paused/, code);
  }
  const other = explainDbError(new Error(`weird failure for ${GOOD_ENV.SUPABASE_DB_URL}`), host, GOOD_ENV.SUPABASE_DB_URL);
  assert.ok(!other.detail.includes(SECRET_PASSWORD));
  assert.ok(!other.detail.includes(GOOD_ENV.SUPABASE_DB_URL));
});

test("database check: connects, explains a failure, and skips without a connection string", async () => {
  let closed = false;
  const connected = await checkDatabase(GOOD_ENV, async () => ({ sql: {} as never, host: "x", close: async () => { closed = true; } }));
  assert.equal(connected.result.status, "ok");
  assert.match(connected.result.detail, /db\.abcd1234\.supabase\.co/);
  assert.ok(connected.handle);
  assert.ok(!JSON.stringify(connected.result).includes(SECRET_PASSWORD));
  await connected.handle!.close();
  assert.equal(closed, true);

  const failed = await checkDatabase(GOOD_ENV, async () => { throw dbError("28P01", "password authentication failed"); });
  assert.equal(failed.result.status, "fail");
  assert.equal(failed.handle, null);
  assert.ok(!JSON.stringify(failed.result).includes(SECRET_PASSWORD));

  const skipped = await checkDatabase({}, async () => { throw new Error("should not be called"); });
  assert.equal(skipped.result.status, "skip");
});

test("API check: reachable, key rejected, unreachable, and skipped", async () => {
  assert.equal((await checkApi(GOOD_ENV, async () => 200)).status, "ok");
  const rejected = await checkApi(GOOD_ENV, async () => 401);
  assert.equal(rejected.status, "fail");
  assert.match(rejected.detail, /service role key/);
  const down = await checkApi(GOOD_ENV, async () => { throw new Error("fetch failed"); });
  assert.equal(down.status, "fail");
  assert.match(down.fix ?? "", /paused/);
  assert.equal((await checkApi(GOOD_ENV, async () => 503)).status, "warn");
  assert.equal((await checkApi({}, async () => 200)).status, "skip");
  assert.ok(!JSON.stringify([rejected, down]).includes(SECRET_KEY));
});

test("extensions check", () => {
  assert.equal(checkExtensions([], 0).detail, "None installed.");
  assert.equal(checkExtensions([], 2).detail, "2 installed.");
  const stale = checkExtensions(["web/extensions.generated.ts"], 1);
  assert.equal(stale.status, "fail");
  assert.match(stale.fix ?? "", /extension regenerate/);
  const broken = checkExtensions(new Error("semipress-ext-x isn't in node_modules"), 0);
  assert.equal(broken.status, "fail");
  assert.match(broken.detail, /node_modules/);
});

async function content(files: Record<string, string>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-doctor-content-"));
  for (const [name, body] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), body);
  }
  return dir;
}

test("content folder: skipped without --content-dir; checks site.yml and counts the files", async () => {
  assert.equal((await checkContent(undefined)).status, "skip");
  const good = await content({ "site.yml": "site_title: T\nhero:\n  headline: H\n", "posts/a/post.md": "---\ntitle: A\nslug: a\n---\n", "pages/about.md": "---\ntitle: About\nslug: about\n---\n" });
  const ok = await checkContent(good);
  assert.equal(ok.status, "ok");
  assert.match(ok.detail, /1 post, 1 page, 0 series/);
  const missing = await checkContent(path.join(good, "nope"));
  assert.equal(missing.status, "fail");
  assert.match(missing.detail, /isn't a folder/);
  const noSite = await checkContent(await content({ "posts/a/post.md": "x" }));
  assert.equal(noSite.status, "fail");
  assert.match(noSite.detail, /No site\.yml/);
  const bad = await checkContent(await content({ "site.yml": "site_title: T\n" }));
  assert.equal(bad.status, "fail");
  assert.match(bad.detail, /hero\.headline/);
  const ext = await checkContent(await content({ "site.yml": "site_title: T\nhero:\n  headline: H\nextensions:\n  nope: {}\n" }));
  assert.equal(ext.status, "fail");
  assert.match(ext.detail, /isn't installed/);
});

const baseDeps = (over: Partial<Deps> = {}): Deps => ({
  env: GOOD_ENV,
  nodeVersion: "24.15.0",
  repoRoot: "/repo",
  exists: async () => true,
  readText: async () => "NEXT_PUBLIC_SUPABASE_URL=u\nNEXT_PUBLIC_SUPABASE_ANON_KEY=k\n",
  run: async () => ({ ok: true, stdout: "1.0.0\n" }),
  chromiumPath: async () => "/x/chromium",
  openDatabase: async () => ({ sql: {} as never, host: "h", close: async () => {} }),
  apiStatus: async () => 200,
  migrationSources: async () => [],
  describeMigrations: async () => ({ state: "current", applied: 1, pending: [], heldBack: [], warnings: [] }),
  extensionsStale: async () => ({ stale: [], installed: 0 }),
  ...over,
});

test("a healthy setup reports no problems", async () => {
  const report = await runDoctor(baseDeps(), {});
  assert.deepEqual(report.checks.map((c) => c.id), ["node", "git", "chromium", "claude", "credentials", "site-credentials", "database", "api", "migrations", "extensions", "content"]);
  assert.deepEqual(report.summary, { ok: 10, warn: 0, fail: 0, skip: 1 });
  assert.match(formatDoctor(report).at(-1) ?? "", /Everything needed looks good/);
});

test("missing credentials skip the database, API and migrations checks instead of piling on", async () => {
  const report = await runDoctor(baseDeps({ env: {} }), {});
  const byId = Object.fromEntries(report.checks.map((c) => [c.id, c.status]));
  assert.equal(byId.credentials, "fail");
  assert.deepEqual([byId.database, byId.api, byId.migrations], ["skip", "skip", "skip"]);
  assert.equal(report.summary.fail, 1);
});

test("a failed connection skips the migrations check, and the connection is always closed", async () => {
  const failing = await runDoctor(baseDeps({ openDatabase: async () => { throw dbError("ECONNREFUSED"); } }), {});
  const byId = Object.fromEntries(failing.checks.map((c) => [c.id, c.status]));
  assert.deepEqual([byId.database, byId.migrations], ["fail", "skip"]);
  let closed = 0;
  await runDoctor(baseDeps({ openDatabase: async () => ({ sql: {} as never, host: "h", close: async () => { closed++; } }) }), {});
  assert.equal(closed, 1);
  await runDoctor(baseDeps({ openDatabase: async () => ({ sql: {} as never, host: "h", close: async () => { closed++; } }), describeMigrations: async () => { throw new Error("query failed"); } }), {});
  assert.equal(closed, 2);
});

test("migration states map to statuses and fixes", async () => {
  const state = async (s: object) => (await runDoctor(baseDeps({ describeMigrations: async () => ({ state: "current", applied: 3, pending: [], heldBack: [], warnings: [], ...s }) as never }), {})).checks.find((c) => c.id === "migrations")!;
  const empty = await state({ state: "empty", applied: 0 });
  assert.deepEqual([empty.status, empty.fix], ["fail", "npm run semi -- migrate"]);
  const untracked = await state({ state: "untracked", applied: 0 });
  assert.deepEqual([untracked.status, untracked.fix], ["warn", "npm run semi -- migrate --baseline"]);
  const behind = await state({ state: "behind", pending: [{ source: "core", name: "0002_x" }, { source: "hello", name: "0001_note" }] });
  assert.equal(behind.status, "fail");
  assert.match(behind.detail, /2 migrations pending \(core\/0002_x, hello\/0001_note\)/);
  const waiting = await state({ heldBack: [{ source: "core", name: "0004_drop" }] });
  assert.equal(waiting.status, "warn");
  assert.match(waiting.detail, /1 contract migration waiting \(core\/0004_drop\)/);
  assert.equal(waiting.fix, "After you deploy the site that no longer needs what it removes: npm run semi -- migrate --contract");
  const changed = await state({ warnings: ["core/0001_a was changed after it was applied."] });
  assert.equal(changed.status, "warn");
  assert.match(changed.detail, /changed after it was applied/);
  const ok = await state({});
  assert.deepEqual([ok.status, ok.detail], ["ok", "Up to date (3 applied)."]);
});

test("output: symbols, indented fixes and the summary line", async () => {
  const report = await runDoctor(baseDeps({ chromiumPath: async () => null, env: { ...GOOD_ENV, SUPABASE_URL: "nope" } }), {});
  const lines = formatDoctor(report);
  assert.equal(lines[0], "Semipress doctor");
  assert.ok(lines.some((l) => /^ {2}! Chromium {2,}Not installed/.test(l)));
  assert.ok(lines.some((l) => /^ {2}✗ Credentials/.test(l)));
  const chromium = lines.find((l) => /Chromium/.test(l))!;
  const fix = lines.find((l) => /Fix: npx playwright install chromium$/.test(l))!;
  assert.equal(fix.search(/\S/), chromium.indexOf("Not installed"));
  assert.match(lines.at(-1) ?? "", /1 problem to fix, 1 warning\./);
});

test("JSON: ok is true only when nothing failed", async () => {
  const good = doctorJson(await runDoctor(baseDeps(), {}));
  assert.equal(good.ok, true);
  assert.equal(good.command, "doctor");
  assert.deepEqual(Object.keys(good.checks[0]).sort(), ["detail", "id", "status", "title"]);
  const bad = doctorJson(await runDoctor(baseDeps({ env: {} }), {}));
  assert.equal(bad.ok, false);
  assert.ok(bad.checks.find((c) => c.id === "credentials")?.fix);
});

const jwt = (role: string) => `h.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.s`;

test("credentials: Supabase's own [YOUR-PASSWORD] placeholder and brackets around a real password are caught", () => {
  const placeholder = checkCredentials({ ...GOOD_ENV, SUPABASE_DB_URL: "postgresql://postgres:[YOUR-PASSWORD]@db.abcd1234.supabase.co:5432/postgres" }, true);
  assert.equal(placeholder.status, "fail");
  assert.match(placeholder.detail, /still the example value/);
  const brackets = checkCredentials({ ...GOOD_ENV, SUPABASE_DB_URL: `postgresql://postgres:[${SECRET_PASSWORD}]@db.abcd1234.supabase.co:5432/postgres` }, true);
  assert.equal(brackets.status, "fail");
  assert.match(brackets.detail, /square brackets around the password/);
  assert.ok(!JSON.stringify(brackets).includes(SECRET_PASSWORD));
});

test("credentials: a password with # / ? @ that breaks the connection string gets the encoding advice", () => {
  const broken = checkCredentials({ ...GOOD_ENV, SUPABASE_DB_URL: "postgresql://postgres:pa#ss@db.abcd1234.supabase.co:5432/postgres" }, true);
  assert.equal(broken.status, "fail");
  assert.match(broken.detail, /can't be read as a connection string/);
  assert.match(broken.fix ?? "", /percent-encode/);
});

test("credentials: http:// is refused except for this computer", () => {
  const remote = checkCredentials({ ...GOOD_ENV, SUPABASE_URL: "http://abcd1234.supabase.co" }, true);
  assert.equal(remote.status, "fail");
  assert.match(remote.detail, /unencrypted/);
  assert.equal(checkCredentials({ ...GOOD_ENV, SUPABASE_URL: "http://127.0.0.1:54321" }, true).status, "ok");
});

test("site credentials: export lines count, example values don't", () => {
  assert.equal(checkSiteCredentials("export NEXT_PUBLIC_SUPABASE_URL=https://a.supabase.co\nexport NEXT_PUBLIC_SUPABASE_ANON_KEY=abc\n").status, "ok");
  const example = checkSiteCredentials("NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=abc\n");
  assert.equal(example.status, "warn");
  assert.match(example.detail, /NEXT_PUBLIC_SUPABASE_URL/);
});

test("key kinds are read without showing the key", () => {
  assert.equal(keyKind(jwt("service_role")), "service");
  assert.equal(keyKind(jwt("anon")), "anon");
  assert.equal(keyKind("sb_secret_abc"), "service");
  assert.equal(keyKind("sb_publishable_abc"), "anon");
  assert.equal(keyKind("not-a-key"), "unknown");
  assert.equal(keyKind("a.b.c"), "unknown");
});

test("API check: an anon key in the service role slot is caught before anything is sent", async () => {
  let called = false;
  const anon = jwt("anon");
  const r = await checkApi({ ...GOOD_ENV, SUPABASE_SERVICE_ROLE_KEY: anon }, async () => { called = true; return 200; });
  assert.equal(r.status, "fail");
  assert.match(r.detail, /anon \(public\) key/);
  assert.equal(called, false);
  assert.ok(!JSON.stringify(r).includes(anon));
  assert.equal((await checkApi({ ...GOOD_ENV, SUPABASE_SERVICE_ROLE_KEY: jwt("service_role") }, async () => 200)).status, "ok");
  assert.equal((await checkApi(GOOD_ENV, async () => 302)).status, "warn");
});

test("redaction removes the connection string and the password in every form", () => {
  const url = "postgresql://postgres:p%40ss-100@db.x.supabase.co:5432/postgres";
  const out = redact(`failed for ${url}; also p%40ss-100 and p@ss-100`, url);
  assert.ok(!out.includes("p%40ss-100") && !out.includes("p@ss-100") && !out.includes(url));
  // a literal % in the password can't be decoded, so only the raw form is removed
  const odd = "postgresql://postgres:100%pw@db.x.supabase.co:5432/postgres";
  assert.ok(!redact("saw 100%pw here", odd).includes("100%pw"));
  assert.match(explainDbError(dbError("EAI_AGAIN"), "db.x.supabase.co", odd).fix, /paused/);
});

test("scrub: no secret value survives anywhere in a result", () => {
  const dirty = [{ id: "a", title: "A", status: "fail" as const, detail: `key ${SECRET_KEY} and ${GOOD_ENV.SUPABASE_DB_URL}`, fix: `use ${SECRET_PASSWORD}` }];
  const out = JSON.stringify(scrub(dirty, GOOD_ENV));
  for (const secret of [SECRET_KEY, SECRET_PASSWORD, GOOD_ENV.SUPABASE_DB_URL]) assert.ok(!out.includes(secret), secret);
  assert.match(out, /<hidden>/);
});

test("secret sweep: errors that contain every secret never reach the report", async () => {
  const leak = `${SECRET_KEY} ${SECRET_PASSWORD} ${GOOD_ENV.SUPABASE_DB_URL}`;
  const report = await runDoctor(
    baseDeps({
      openDatabase: async () => ({ sql: {} as never, host: "h", close: async () => { throw new Error(leak); } }),
      describeMigrations: async () => { throw new Error(`migrations: ${leak}`); },
      apiStatus: async () => { throw new Error(leak); },
      extensionsStale: async () => { throw new Error(`extensions: ${leak}`); },
      migrationSources: async () => { throw new Error(leak); },
    }),
    {},
  );
  const text = JSON.stringify(doctorJson(report)) + formatDoctor(report).join("\n");
  for (const secret of [SECRET_KEY, SECRET_PASSWORD, GOOD_ENV.SUPABASE_DB_URL]) assert.ok(!text.includes(secret), secret);
  assert.ok(report.checks.find((c) => c.id === "migrations")?.fix, "a check that couldn't run still says what to do");
});

test("a Claude Code path set to nothing falls back to claude", async () => {
  const seen: string[] = [];
  await runDoctor(baseDeps({ env: { ...GOOD_ENV, STUDIO_CLAUDE_BIN: "" }, run: async (cmd) => { seen.push(cmd); return { ok: true, stdout: "x" }; } }), {});
  assert.deepEqual(seen, ["git", "claude"]);
});

test("withTimeout: passes the value through, and gives up on a promise that never settles", async () => {
  assert.equal(await withTimeout(Promise.resolve(7), 1000, "x"), 7);
  await assert.rejects(withTimeout(new Promise(() => {}), 20, "Reading the state"), /Reading the state took longer than 0\.02 seconds/);
});
