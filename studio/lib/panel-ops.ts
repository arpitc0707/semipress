import fs from "node:fs/promises";
import { StudioError } from "./errors";
import { listEntries, readEntry, removeEntry, writeEntry } from "./extension-files";

type Panel = { folderAbs: string; settings: unknown; theme: unknown };

export async function handlePanelOp(panel: Panel, op: unknown, rawArgs: unknown): Promise<unknown> {
  const args = (rawArgs && typeof rawArgs === "object" ? rawArgs : {}) as Record<string, unknown>;
  // The extension's folder is created on first use; resolving a path never creates it.
  if (op === "list" || op === "read" || op === "write" || op === "remove") await fs.mkdir(panel.folderAbs, { recursive: true });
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
