#!/usr/bin/env node
import { publishContent } from "./publish.js";
import type { SyncAction } from "./sync/shared.js";
import { closeSql } from "./db.js";
import { getSchema, formatSchemaHuman } from "./schema.js";
import { classifyError, UsageError } from "./errors.js";
import { runStudio } from "./studio-command.js";

const TOP_LEVEL_HELP = `semi — publish your content folder to Supabase

Usage:
  semi <command> [options]

Commands:
  publish   Sync posts, pages, series, and site settings (site.yml) from a content folder into Supabase
  schema    Describe the content model: frontmatter fields, directives, reserved slugs
  studio    Open the local Studio to edit and publish posts

Run \`semi <command> --help\` for command-specific options and an example.`;

const PUBLISH_HELP = `semi publish — sync posts, pages, series, and site settings (site.yml) into Supabase

Usage:
  semi publish --content-dir <path> [--dry-run] [--json]

Options:
  --content-dir <path>   Required. Path to your content folder (the one holding site.yml, posts/, pages/ and series/).
  --dry-run               Show what would change without writing anything.
  --json                  Print a single machine-readable JSON result instead of plain text.
  --help, -h              Show this help.

Example:
  semi publish --content-dir ~/my-publication --dry-run --json

Exit codes:
  0 success   2 usage error   3 validation error   4 config error   5 network/database error   6 conflict`;

const SCHEMA_HELP = `semi schema — describe the content model this CLI parses and persists

Usage:
  semi schema [--json]

Options:
  --json   Print the schema as JSON instead of a human-readable summary.
  --help, -h   Show this help.

Example:
  semi schema --json`;

function parseFlags(args: string[]) {
  const json = args.includes("--json");
  const dryRun = args.includes("--dry-run");
  const help = args.includes("--help") || args.includes("-h");
  const contentDirIndex = args.indexOf("--content-dir");
  const contentDir = contentDirIndex === -1 ? undefined : args[contentDirIndex + 1];
  return { json, dryRun, help, contentDir };
}

function describeAction(action: SyncAction, dryRun: boolean, previousSlug?: string): string {
  if (action === "unchanged") return "unchanged";
  if (action === "would-remove") return "would remove from the site";
  if (action === "removed") return "removed from the site";
  const verb = dryRun ? "would sync" : "synced";
  return previousSlug ? `${verb}, was ${previousSlug}; the old address redirects` : verb;
}

async function runPublish(args: string[]): Promise<void> {
  const { json, dryRun, help, contentDir } = parseFlags(args);
  if (help) {
    console.log(PUBLISH_HELP);
    return;
  }
  if (!contentDir) {
    throw new UsageError("Missing required flag: --content-dir <path>");
  }

  const result = await publishContent(contentDir, {
    dryRun,
    onItem: json ? undefined : (kind, item) => console.log(`${kind}: ${item.slug} (${describeAction(item.action, dryRun, item.previousSlug)})`),
  });

  if (json) {
    console.log(JSON.stringify({ ok: true, command: "publish", dryRun, ...result }));
    return;
  }

  const total = result.summary;
  console.log(
    dryRun
      ? `\nDry run: ${total.wouldSync} item(s) would sync, ${total.wouldRemove ? `${total.wouldRemove} would be removed, ` : ""}${total.unchanged} unchanged. Nothing was written.`
      : `\nDone. ${total.synced} item(s) synced, ${total.removed ? `${total.removed} removed, ` : ""}${total.unchanged} unchanged.`,
  );
}

function runSchema(args: string[]): void {
  const { json, help } = parseFlags(args);
  if (help) {
    console.log(SCHEMA_HELP);
    return;
  }
  const schema = getSchema();
  if (json) {
    console.log(JSON.stringify({ ok: true, command: "schema", schema }));
  } else {
    console.log(formatSchemaHuman(schema));
  }
}

async function main(): Promise<void> {
  const [, , command, ...rest] = process.argv;

  if (!command || command === "--help" || command === "-h") {
    console.log(TOP_LEVEL_HELP);
    return;
  }
  if (command === "publish") {
    await runPublish(rest);
    return;
  }
  if (command === "schema") {
    runSchema(rest);
    return;
  }
  if (command === "studio") {
    await runStudio(rest);
    return;
  }
  throw new UsageError(`Unknown command: ${command}. Run \`semi --help\` for usage.`);
}

try {
  await main();
} catch (err) {
  const { type, exitCode, message } = classifyError(err);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ ok: false, error: { type, message } }));
  } else {
    console.error(`Error: ${message}`);
  }
  process.exitCode = exitCode;
} finally {
  await closeSql();
}
