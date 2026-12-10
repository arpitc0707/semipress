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
