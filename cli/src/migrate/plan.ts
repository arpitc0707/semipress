// cli/src/migrate/plan.ts
// What is applied, what is pending and what is held back: pure, no database.
// See docs/specs/2026-12-11-semi-migrate-design.md §4 and §5.
import { refName, type MigrationFile, type Ref } from "./files.js";

export type Tracked = Ref & { checksum: string };

export type Status = {
  applied: MigrationFile[];
  pending: MigrationFile[];
  warnings: string[];
};

/**
 * `knownSources`: the sources that are installed. A recorded migration of one
 * that isn't (a removed extension) is left alone instead of warning forever.
 */
export function statusOf(files: MigrationFile[], tracked: Tracked[], knownSources?: Set<string>): Status {
  const byName = new Map(tracked.map((t) => [refName(t), t]));
  const known = new Set(files.map(refName));
  const applied: MigrationFile[] = [];
  const pending: MigrationFile[] = [];
  const warnings: string[] = [];
  for (const file of files) {
    const record = byName.get(refName(file));
    if (!record) {
      pending.push(file);
      continue;
    }
    applied.push(file);
    if (record.checksum !== file.checksum) {
      warnings.push(`${refName(file)} was changed after it was applied. Never edit an applied migration; add a new one instead.`);
    }
  }
  for (const record of tracked) {
    if (!known.has(refName(record)) && (!knownSources || knownSources.has(record.source))) warnings.push(`${refName(record)} is recorded as applied, but its file wasn't found.`);
  }
  // Compared against what the database recorded, so it still counts when the
  // later file has since gone missing.
  const numberOf = (r: Ref) => Number(r.name.slice(0, 4));
  for (const file of pending) {
    const later = tracked
      .filter((t) => t.source === file.source && numberOf(t) > file.number)
      .sort((x, y) => numberOf(x) - numberOf(y));
    if (later.length) {
      warnings.push(`${refName(file)} is numbered lower than ${refName(later[later.length - 1])}, which is already applied, so it will be applied out of order.`);
    }
  }
  return { applied, pending, warnings };
}

export type Plan = { toApply: MigrationFile[]; heldBack: MigrationFile[] };

/**
 * On a database in use, the run stops before the first contract migration and
 * everything after it waits. A brand-new database holds nothing back (no site
 * is running against it), and `--contract` lifts the hold.
 */
export function planRun(pending: MigrationFile[], opts: { inUse: boolean; contract: boolean }): Plan {
  if (!opts.inUse || opts.contract) return { toApply: pending, heldBack: [] };
  const first = pending.findIndex((f) => f.contract);
  if (first === -1) return { toApply: pending, heldBack: [] };
  return { toApply: pending.slice(0, first), heldBack: pending.slice(first) };
}
