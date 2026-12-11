// cli/src/migrate/files.ts
// Finding the migration files: Semipress's own and each installed extension's.
// See docs/specs/2026-12-11-semi-migrate-design.md §2.
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { ConfigError } from "../errors.js";
import { packageDir } from "../extensions/registry.js";

export const MIGRATION_FILE = /^(\d{4})_([a-z0-9_]+)\.sql$/;

/** Each migration already runs in its own transaction, so these would break it. */
export function transactionProblem(sql: string): string | null {
  if (/^\s*(begin|commit|rollback|start\s+transaction)\s*;/im.test(sql)) return "it has its own begin, commit or rollback";
  if (/\bcreate\s+(unique\s+)?index\s+concurrently\b/i.test(sql)) return "`create index concurrently` can't run inside a transaction";
  return null;
}

export type Ref = { source: string; name: string };

export type MigrationFile = Ref & {
  /** The file's four-digit number. */
  number: number;
  path: string;
  sql: string;
  checksum: string;
  /** The first line is `-- semipress: contract`. */
  contract: boolean;
};

/** "core/0001_initial_schema": how a migration is named in messages. */
export const refName = (r: Ref): string => `${r.source}/${r.name}`;

/** SHA-256 of the file, with line endings normalised so a Windows checkout matches. */
export function checksumOf(sql: string): string {
  return createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");
}

/** A contract migration says so on its first line. */
export function isContract(sql: string): boolean {
  const first = sql.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? "";
  return /^--\s*semipress:\s*contract\s*$/i.test(first.trim());
}

export async function readMigrationDir(dir: string, source: string): Promise<MigrationFile[]> {
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const files: MigrationFile[] = [];
  const byNumber = new Map<number, string>();
  for (const entry of entries.filter((e) => !e.startsWith(".")).sort()) {
    const match = MIGRATION_FILE.exec(entry);
    if (!match) {
      throw new ConfigError(
        `${path.join(dir, entry)} isn't a valid migration file name. Migrations are named NNNN_description.sql: four digits, then lowercase letters, digits and underscores.`,
      );
    }
    const number = Number(match[1]);
    const other = byNumber.get(number);
    if (other) throw new ConfigError(`Two migrations in ${dir} have the number ${match[1]}: ${other} and ${entry}.`);
    byNumber.set(number, entry);
    const full = path.join(dir, entry);
    const sql = await fs.readFile(full, "utf8");
    const problem = transactionProblem(sql);
    if (problem) throw new ConfigError(`${full} can't be applied: ${problem}. Each migration already runs in its own transaction.`);
    files.push({ source, name: entry.slice(0, -".sql".length), number, path: full, sql, checksum: checksumOf(sql), contract: isContract(sql) });
  }
  return files.sort((a, b) => a.number - b.number);
}

export type MigrationSource = { source: string; dir: string };

/** Each source in the order given, its files by number. */
export async function discoverMigrations(sources: MigrationSource[]): Promise<MigrationFile[]> {
  const all: MigrationFile[] = [];
  for (const s of sources) all.push(...(await readMigrationDir(s.dir, s.source)));
  return all;
}

/**
 * Core first, then each installed extension in the given order.
 * `strict`: an extension whose package folder is missing is an error (the
 * command), otherwise it simply has no migrations (the publish check).
 */
export async function migrationSources(
  repoRoot: string,
  extensions: { id: string; package: string }[],
  opts: { strict: boolean },
): Promise<MigrationSource[]> {
  const sources: MigrationSource[] = [{ source: "core", dir: path.join(repoRoot, "supabase", "migrations") }];
  for (const ext of extensions) {
    const dir = packageDir(repoRoot, ext.package);
    if (opts.strict && !(await fs.stat(dir).catch(() => null))) {
      throw new ConfigError(`The extension "${ext.id}" is installed (extensions.json) but ${ext.package} isn't in node_modules. Run \`npm install\`.`);
    }
    sources.push({ source: ext.id, dir: path.join(dir, "migrations") });
  }
  return sources;
}
