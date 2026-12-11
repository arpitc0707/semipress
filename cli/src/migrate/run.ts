// cli/src/migrate/run.ts
// Applying migrations, baselining a database set up by hand, and the check
// `semi publish` makes. See docs/specs/2026-12-11-semi-migrate-design.md.
import type { getSql } from "../db.js";
import { ConfigError } from "../errors.js";
import { discoverMigrations, refName, type MigrationFile, type MigrationSource, type Ref } from "./files.js";
import { planRun, statusOf, type Tracked } from "./plan.js";

type Sql = ReturnType<typeof getSql>;

const LOCK = "semipress_migrate";

export type MigrateResult = {
  mode: "apply" | "baseline";
  dryRun: boolean;
  /** The database has the tracking table once the run is over. */
  tracked: boolean;
  /** Applied now (baseline: marked as applied). In a dry run, empty. */
  applied: Ref[];
  /** In a dry run, what would be applied. */
  pending: Ref[];
  /** Contract migrations waiting for `--contract`. */
  heldBack: Ref[];
  warnings: string[];
};

/** A migration's SQL failed. The `code` makes the CLI exit like any database error. */
export class MigrationError extends Error {
  code = "migration_failed";
}

const asRef = (r: Ref): Ref => ({ source: r.source, name: r.name });

export async function readTracking(sql: Sql): Promise<{ exists: boolean; rows: Tracked[] }> {
  const [found] = await sql`select to_regclass('public.semipress_migration') is not null as exists`;
  if (!found.exists) return { exists: false, rows: [] };
  const rows = await sql`select source, name, checksum from public.semipress_migration order by source, name`;
  return { exists: true, rows: rows.map((r) => ({ source: String(r.source), name: String(r.name), checksum: String(r.checksum) })) };
}

async function hasSemipressTables(sql: Sql): Promise<boolean> {
  const [found] = await sql`select to_regclass('public.site_setting') is not null as found`;
  return Boolean(found.found);
}

// Created by this command, not by a migration file. No policies: with row
// level security on, the public key can't read it.
async function createTrackingTable(tx: { unsafe(query: string): PromiseLike<unknown> }): Promise<void> {
  await tx.unsafe(`create table if not exists public.semipress_migration (
    source     text not null,
    name       text not null,
    checksum   text not null,
    applied_at timestamptz not null default now(),
    primary key (source, name)
  )`);
  await tx.unsafe("alter table public.semipress_migration enable row level security");
}

async function prepareTracking(sql: Sql): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${LOCK}))`;
    await createTrackingTable(tx);
  });
}

/** One migration in its own transaction: lock, check again, run, record. */
export async function applyMigration(sql: Sql, file: MigrationFile): Promise<"applied" | "skipped"> {
  await prepareTracking(sql);
  try {
    return await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${LOCK}))`;
      const seen = await tx`select 1 as one from public.semipress_migration where source = ${file.source} and name = ${file.name}`;
      if (seen.length) return "skipped" as const;
      await tx.unsafe(file.sql);
      await tx`insert into public.semipress_migration (source, name, checksum) values (${file.source}, ${file.name}, ${file.checksum})`;
      return "applied" as const;
    });
  } catch (err) {
    throw new MigrationError(`Migration ${refName(file)} failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export const UNTRACKED_DATABASE =
  "This database already has Semipress tables but isn't tracked yet. If it was set up from the migration files, run `npm run semi -- migrate --baseline` once.";

export async function migrate(
  sql: Sql,
  sources: MigrationSource[],
  opts: { dryRun?: boolean; contract?: boolean },
): Promise<MigrateResult> {
  const files = await discoverMigrations(sources);
  const tracking = await readTracking(sql);
  // A tracking table with no rows (a baseline that failed halfway) is still untracked.
  if (tracking.rows.length === 0 && (await hasSemipressTables(sql))) throw new ConfigError(UNTRACKED_DATABASE);
  const status = statusOf(files, tracking.rows, new Set(sources.map((x) => x.source)));
  // In use: something was applied or baselined before this run.
  const plan = planRun(status.pending, { inUse: tracking.rows.length > 0, contract: Boolean(opts.contract) });
  const result: MigrateResult = {
    mode: "apply",
    dryRun: Boolean(opts.dryRun),
    tracked: tracking.rows.length > 0,
    applied: [],
    pending: [],
    heldBack: plan.heldBack.map(asRef),
    warnings: status.warnings,
  };
  if (opts.dryRun) {
    result.pending = plan.toApply.map(asRef);
    return result;
  }
  for (const file of plan.toApply) {
    if ((await applyMigration(sql, file)) === "applied") result.applied.push(asRef(file));
    result.tracked = true;
  }
  return result;
}

/**
 * For a database whose migrations were applied by hand before this command
 * existed: record them as applied without running them. By default the core
 * migrations (on a database that isn't tracked yet); with `extensions`, only
 * those installed extensions' migrations (on a database that is).
 */
export async function baseline(
  sql: Sql,
  sources: MigrationSource[],
  opts: { through?: number; dryRun?: boolean; extensions?: string[] },
): Promise<MigrateResult> {
  const all = await discoverMigrations(sources);
  const tracking = await readTracking(sql);
  let marked: MigrationFile[];
  if (opts.extensions?.length) {
    if (tracking.rows.length === 0) {
      throw new ConfigError("Baseline Semipress's own migrations first (`npm run semi -- migrate --baseline`), then mark an extension's.");
    }
    for (const id of opts.extensions) {
      if (id === "core" || !sources.some((x) => x.source === id)) {
        throw new ConfigError(id === "core" ? "`--extension` is for extensions; leave it out to baseline Semipress's own migrations." : `The extension "${id}" isn't installed.`);
      }
    }
    const recorded = new Set(tracking.rows.map(refName));
    marked = all.filter((f) => opts.extensions!.includes(f.source) && !recorded.has(refName(f)));
  } else {
    if (tracking.rows.length > 0) {
      throw new ConfigError("This database is already tracked by `semi migrate`, so there is nothing to baseline. Run `npm run semi -- migrate` to apply what's missing.");
    }
    if (!(await hasSemipressTables(sql))) {
      throw new ConfigError("This database has no Semipress tables, so it looks new. Run `npm run semi -- migrate` to set it up instead of baselining it.");
    }
    marked = all.filter((f) => f.source === "core" && (opts.through === undefined || f.number <= opts.through));
    if (marked.length === 0) {
      throw new ConfigError(opts.through === undefined ? "There are no core migrations to baseline." : `No core migrations are numbered ${String(opts.through).padStart(4, "0")} or lower; there is nothing to baseline.`);
    }
  }
  if (!opts.dryRun && marked.length) {
    // One transaction, so a failure can't leave an empty tracking table behind.
    await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${LOCK}))`;
      await createTrackingTable(tx);
      for (const f of marked) {
        await tx`insert into public.semipress_migration (source, name, checksum) values (${f.source}, ${f.name}, ${f.checksum}) on conflict do nothing`;
      }
    });
  }
  return { mode: "baseline", dryRun: Boolean(opts.dryRun), tracked: !opts.dryRun || tracking.rows.length > 0, applied: marked.map(asRef), pending: [], heldBack: [], warnings: [] };
}

export type MigrationState = {
  /** empty: no Semipress tables; untracked: tables but no tracking rows; behind: pending migrations; current: up to date. */
  state: "empty" | "untracked" | "behind" | "current";
  applied: number;
  /** Pending and not held back. */
  pending: Ref[];
  /** Contract migrations waiting for `--contract`. */
  heldBack: Ref[];
  warnings: string[];
};

/** Where the database stands, for `semi doctor` and the publish check. Reads only. */
export async function describeMigrations(sql: Sql, sources: MigrationSource[]): Promise<MigrationState> {
  const tracking = await readTracking(sql);
  // A tracking table with no rows is still untracked (see migrate).
  if (tracking.rows.length === 0) {
    return { state: (await hasSemipressTables(sql)) ? "untracked" : "empty", applied: 0, pending: [], heldBack: [], warnings: [] };
  }
  const status = statusOf(await discoverMigrations(sources), tracking.rows, new Set(sources.map((x) => x.source)));
  const plan = planRun(status.pending, { inUse: true, contract: false });
  return {
    state: plan.toApply.length ? "behind" : "current",
    applied: status.applied.length,
    pending: plan.toApply.map(asRef),
    heldBack: plan.heldBack.map(asRef),
    warnings: status.warnings,
  };
}

export type Gate = {
  tracked: boolean;
  /** Not tracked and no Semipress tables either: a database that was never set up. */
  empty: boolean;
  pending: Ref[];
  warnings: string[];
};

/** What `semi publish` checks: is this tracked database behind? Held-back contract migrations don't count. */
export async function checkMigrations(sql: Sql, sources: MigrationSource[]): Promise<Gate> {
  const d = await describeMigrations(sql, sources);
  return { tracked: d.state === "behind" || d.state === "current", empty: d.state === "empty", pending: d.pending, warnings: d.warnings };
}
