// cli/src/doctor/command.ts
// `semi doctor`: flags, the real tools the checks use, and the output.
// See docs/specs/2026-12-11-semi-doctor-design.md.
import fs from "node:fs/promises";
import { execFile } from "node:child_process";
import postgres from "postgres";
import { UsageError } from "../errors.js";
import { checkRegistries } from "../extensions/commands.js";
import { repoRoot } from "../extensions/paths.js";
import { readExtensionsFile } from "../extensions/registry.js";
import { migrationSources } from "../migrate/files.js";
import { describeMigrations } from "../migrate/run.js";
import { runDoctor, type Deps, type Report, type Status } from "./checks.js";

export const DOCTOR_HELP = `semi doctor — check your Semipress setup and say how to fix what's wrong

Usage:
  semi doctor [--content-dir <path>] [--json]

Checks Node.js, Git, Chromium and Claude Code, your credentials in cli/.env and
web/.env.local, the database connection, the Supabase API, whether the database
is up to date (see \`semi migrate\`), and your installed extensions. With
--content-dir it also checks your content folder. It only reads: it never changes
anything, and it never prints a secret.

Options:
  --content-dir <path>   Also check this content folder (the one with site.yml).
  --json                 Print a single machine-readable JSON result.
  --help, -h             Show this help.

Example:
  npm run semi -- doctor --content-dir ~/my-publication

Exit codes:
  0 nothing failed (warnings are optional things)   2 usage error   4 something failed`;

export type DoctorFlags = { help: boolean; json: boolean; contentDir?: string };

export function parseDoctorArgs(args: string[]): DoctorFlags {
  const flags: DoctorFlags = { help: false, json: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--help" || a === "-h") flags.help = true;
    else if (a === "--json") flags.json = true;
    else if (a === "--content-dir") {
      const value = args[++i];
      if (!value || value.startsWith("--")) throw new UsageError("--content-dir needs a folder, such as --content-dir ~/my-publication");
      flags.contentDir = value;
    } else throw new UsageError(`Unknown option for semi doctor: ${a}. Run \`semi doctor --help\`.`);
  }
  return flags;
}

const SYMBOL: Record<Status, string> = { ok: "✓", warn: "!", fail: "✗", skip: "-" };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function formatDoctor(report: Report): string[] {
  const width = Math.max(...report.checks.map((c) => c.title.length));
  const indent = " ".repeat(2 + 1 + 1 + width + 2);
  const lines = ["Semipress doctor", ""];
  for (const c of report.checks) {
    lines.push(`  ${SYMBOL[c.status]} ${c.title.padEnd(width)}  ${c.detail}`);
    if (c.fix) lines.push(`${indent}Fix: ${c.fix}`);
  }
  const { fail, warn } = report.summary;
  lines.push("");
  if (fail > 0) lines.push(`${plural(fail, "problem")} to fix${warn ? `, ${plural(warn, "warning")}` : ""}.`);
  else if (warn > 0) lines.push(`Nothing is broken; ${plural(warn, "warning")} about optional things.`);
  else lines.push("Everything needed looks good.");
  return lines;
}

export function doctorJson(report: Report) {
  return {
    ok: report.summary.fail === 0,
    command: "doctor",
    checks: report.checks.map((c) => ({ id: c.id, title: c.title, status: c.status, detail: c.detail, ...(c.fix ? { fix: c.fix } : {}) })),
    summary: report.summary,
  };
}

function realDeps(): Deps {
  const root = repoRoot();
  return {
    env: process.env,
    nodeVersion: process.versions.node,
    repoRoot: root,
    exists: async (p) => Boolean(await fs.stat(p).catch(() => null)),
    readText: async (p) => fs.readFile(p, "utf8").catch(() => null),
    run: (cmd, args) =>
      new Promise((resolve) => {
        execFile(cmd, args, { timeout: 5000 }, (err, stdout) => resolve({ ok: !err, stdout: String(stdout ?? "") }));
      }),
    chromiumPath: async () => {
      try {
        const { chromium } = await import("playwright");
        const executable = chromium.executablePath();
        return (await fs.stat(executable).catch(() => null)) ? executable : null;
      } catch {
        return null;
      }
    },
    openDatabase: async (url) => {
      const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 8 });
      try {
        await sql`select 1`;
      } catch (err) {
        await sql.end({ timeout: 1 }).catch(() => {});
        throw err;
      }
      return { sql, host: new URL(url).hostname, close: () => sql.end({ timeout: 2 }) };
    },
    apiStatus: async (url, key) => {
      // The key goes only in the apikey header, and a redirect is never followed, so it can't be forwarded elsewhere.
      const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/`, { headers: { apikey: key }, redirect: "manual", signal: AbortSignal.timeout(8000) });
      await res.body?.cancel();
      return res.status;
    },
    migrationSources: async () => migrationSources(root, (await readExtensionsFile(root)).extensions, { strict: false }),
    describeMigrations,
    extensionsStale: async () => ({ stale: await checkRegistries(root), installed: (await readExtensionsFile(root)).extensions.length }),
  };
}

export async function runDoctorCommand(args: string[]): Promise<void> {
  const flags = parseDoctorArgs(args);
  if (flags.help) {
    console.log(DOCTOR_HELP);
    return;
  }
  const report = await runDoctor(realDeps(), { contentDir: flags.contentDir });
  if (flags.json) console.log(JSON.stringify(doctorJson(report)));
  else for (const line of formatDoctor(report)) console.log(line);
  if (report.summary.fail > 0) process.exitCode = 4;
}
