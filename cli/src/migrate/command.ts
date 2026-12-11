// cli/src/migrate/command.ts
// `semi migrate`: flags, output and exit behaviour.
// See docs/specs/2026-12-11-semi-migrate-design.md §1 and §8.
import { getSql } from "../db.js";
import { UsageError } from "../errors.js";
import { repoRoot } from "../extensions/paths.js";
import { readExtensionsFile } from "../extensions/registry.js";
import { migrationSources, refName } from "./files.js";
import { baseline, migrate, type MigrateResult } from "./run.js";

export const MIGRATE_HELP = `semi migrate — bring the database to the schema this version of Semipress expects

Usage:
  semi migrate [--dry-run] [--json]
  semi migrate --baseline [--through NNNN] [--dry-run] [--json]
  semi migrate --baseline --extension <id> [--extension <id>] [--dry-run] [--json]
  semi migrate --contract [--dry-run] [--json]

Applies every migration the database hasn't run yet: Semipress's own, then each
installed extension's. It remembers what it applied (in the semipress_migration
table) and uses the same SUPABASE_DB_URL as \`semi publish\`.

Options:
  --dry-run          Show what would be applied; change nothing.
  --baseline         For a database whose migrations were applied by hand before this
                     command existed: record Semipress's own migrations as applied
                     without running them. Run it once.
  --through NNNN     With --baseline, mark only migrations numbered up to NNNN.
  --extension <id>   With --baseline, mark an installed extension's migrations instead,
                     for ones you applied by hand (on a database that is already tracked).
                     Can be repeated.
  --contract         Also apply held-back "contract" migrations: ones that remove
                     something the deployed site still reads. Run it after deploying
                     the site that no longer needs it.
  --json             Print a single machine-readable JSON result.
  --help, -h         Show this help.

Example:
  npm run semi -- migrate --dry-run

Exit codes:
  0 success   2 usage error   4 config error   5 network/database error (including a migration that failed)`;

export type MigrateFlags = {
  help: boolean;
  json: boolean;
  dryRun: boolean;
  baseline: boolean;
  contract: boolean;
  through?: number;
  extensions: string[];
};

export function parseMigrateArgs(args: string[]): MigrateFlags {
  const flags: MigrateFlags = { help: false, json: false, dryRun: false, baseline: false, contract: false, extensions: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--help" || a === "-h") flags.help = true;
    else if (a === "--json") flags.json = true;
    else if (a === "--dry-run") flags.dryRun = true;
    else if (a === "--baseline") flags.baseline = true;
    else if (a === "--contract") flags.contract = true;
    else if (a === "--through") {
      const value = args[++i];
      if (!value || !/^\d{1,4}$/.test(value)) throw new UsageError("--through needs a migration number, such as --through 0003");
      flags.through = Number(value);
    } else if (a === "--extension") {
      const value = args[++i];
      if (!value || value.startsWith("--")) throw new UsageError("--extension needs an extension id, such as --extension hello");
      flags.extensions.push(value);
    } else throw new UsageError(`Unknown option for semi migrate: ${a}. Run \`semi migrate --help\`.`);
  }
  if (flags.through !== undefined && !flags.baseline) throw new UsageError("--through only works with --baseline.");
  if (flags.baseline && flags.contract) throw new UsageError("--baseline and --contract can't be used together.");
  if (flags.extensions.length && !flags.baseline) throw new UsageError("--extension only works with --baseline.");
  if (flags.extensions.length && flags.through !== undefined) throw new UsageError("--through only applies to Semipress's own migrations, not with --extension.");
  return flags;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function formatMigrate(r: MigrateResult): string[] {
  const lines: string[] = [];
  if (r.mode === "baseline") {
    for (const m of r.applied) lines.push(`${refName(m)}  ${r.dryRun ? "would be marked as applied" : "marked as applied"}`);
    lines.push(
      r.dryRun
        ? `\nDry run: ${plural(r.applied.length, "migration")} would be marked as applied. Nothing was run or written.`
        : `\nMarked ${plural(r.applied.length, "migration")} as applied. Nothing was run. Run \`npm run semi -- migrate\` to apply anything newer.`,
    );
  } else {
    for (const m of r.dryRun ? r.pending : r.applied) lines.push(`${refName(m)}  ${r.dryRun ? "would apply" : "applied"}`);
    for (const m of r.heldBack) lines.push(`${refName(m)}  waiting`);
    if (r.heldBack.length) {
      lines.push(
        "A migration that starts with `-- semipress: contract` removes something the deployed site may still read, so it waits. Once the site that no longer needs it is deployed, run `npm run semi -- migrate --contract`.",
      );
    }
    const done = r.dryRun ? r.pending.length : r.applied.length;
    if (r.dryRun) {
      lines.push(`\nDry run: ${plural(done, "migration")} would be applied${r.heldBack.length ? `, ${r.heldBack.length} waiting` : ""}. Nothing was written.`);
    } else if (done === 0 && r.heldBack.length === 0) {
      lines.push("The database is up to date.");
    } else {
      lines.push(`\nDone. ${plural(done, "migration")} applied${r.heldBack.length ? `, ${r.heldBack.length} waiting` : ""}.`);
    }
  }
  for (const w of r.warnings) lines.push(`Warning: ${w}`);
  return lines;
}

export function migrateJson(r: MigrateResult) {
  return {
    ok: true,
    command: "migrate",
    mode: r.mode,
    dryRun: r.dryRun,
    tracked: r.tracked,
    applied: r.applied,
    pending: r.pending,
    heldBack: r.heldBack,
    warnings: r.warnings.map((message) => ({ message })),
  };
}

export async function runMigrate(args: string[]): Promise<void> {
  const flags = parseMigrateArgs(args);
  if (flags.help) {
    console.log(MIGRATE_HELP);
    return;
  }
  const root = repoRoot();
  const { extensions } = await readExtensionsFile(root);
  const sources = await migrationSources(root, extensions, { strict: true });
  const sql = getSql();
  const result = flags.baseline
    ? await baseline(sql, sources, { through: flags.through, dryRun: flags.dryRun, extensions: flags.extensions })
    : await migrate(sql, sources, { dryRun: flags.dryRun, contract: flags.contract });
  if (flags.json) console.log(JSON.stringify(migrateJson(result)));
  else for (const line of formatMigrate(result)) console.log(line);
}
