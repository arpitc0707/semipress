#!/usr/bin/env node
// publish, schema and studio import the generated extension registry, which
// imports every installed extension package. They're loaded only when their
// command runs, so a missing or broken package can't break the other commands
// (`semi extension regenerate` and `remove` in particular).
import type { SyncAction } from "./sync/shared.js";
import { closeSql } from "./db.js";
import { ConfigError, classifyError, UsageError } from "./errors.js";
import { addExtension, checkRegistries, listExtensions, npmInstaller, regenerate, removeExtension } from "./extensions/commands.js";
import { repoRoot } from "./extensions/paths.js";

const TOP_LEVEL_HELP = `semi — publish your content folder to Supabase

Usage:
  semi <command> [options]

Commands:
  publish   Sync posts, pages, series, and site settings (site.yml) from a content folder into Supabase
  schema    Describe the content model: frontmatter fields, directives, reserved slugs
  studio    Open the local Studio to edit and publish posts
  init      Create a new content folder for your publication
  import    Bring one of your published posts (from any public link) into your content folder
  migrate   Bring the database to the schema this version expects (core and extensions)
  doctor    Check your setup and say how to fix what's wrong
  extension Install, remove and list extensions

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

const EXTENSION_HELP = `semi extension — install, remove and list extensions

Usage:
  semi extension add <package> [--content-dir <path>] [--json]
  semi extension remove <id> [--content-dir <path>] [--json]
  semi extension list [--content-dir <path>] [--json] [--check]
  semi extension regenerate

<package> is anything npm installs: a package name, a Git URL or a local folder.
With --content-dir, add also adds the extension's entry to site.yml and remove takes it out.
--check fails if the generated registry files don't match extensions.json.

Example:
  semi extension add semipress-ext-hello --content-dir ~/my-publication

After add or remove: commit the Semipress folder, then redeploy your site.

Exit codes:
  0 success   2 usage error   4 config error (refused or out of date)`;

async function runExtension(args: string[]): Promise<void> {
  const { json, help, contentDir } = parseFlags(args);
  const [sub, target] = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--content-dir");
  if (help || !sub) {
    console.log(EXTENSION_HELP);
    return;
  }
  const root = repoRoot();
  const out = (value: unknown, text: string) => console.log(json ? JSON.stringify({ ok: true, command: `extension ${sub}`, ...(value as object) }) : text);
  if (sub === "add") {
    if (!target) throw new UsageError("Missing the package to add: semi extension add <package>");
    const r = await addExtension({ repoRoot: root, contentDir, spec: target, installer: npmInstaller(root) });
    const lines = [`Installed the extension "${r.id}" (${r.package}).`];
    if (r.siteEntry === "added") lines.push(`Added extensions.${r.id} to site.yml; edit its settings there.`);
    if (r.siteEntry === "no-content-dir") lines.push(`Turn it on in your content folder's site.yml:\n  extensions:\n    ${r.id}: {}`);
    if (r.secrets.length) lines.push(`Set these on your web host (and in web/.env.local to run it locally):\n${r.secrets.map((s) => `  ${s.name}${s.required ? "" : " (optional)"}: ${s.description}`).join("\n")}`);
    if (r.migrations.length) lines.push(`Create its database tables: run \`npm run semi -- migrate\` (it has ${r.migrations.length} migration${r.migrations.length === 1 ? "" : "s"}).`);
    lines.push("Then commit this Semipress folder and redeploy your site.");
    out(r, lines.join("\n\n"));
    return;
  }
  if (sub === "remove") {
    if (!target) throw new UsageError("Missing the extension id: semi extension remove <id>");
    const r = await removeExtension({ repoRoot: root, contentDir, id: target, installer: npmInstaller(root) });
    out(r, [
      `Removed ${r.package}.`,
      r.siteEntryRemoved
        ? `Took extensions.${target} out of site.yml.`
        : r.siteEntryError
          ? `Couldn't edit site.yml (${r.siteEntryError}); take extensions.${target} out of site.yml yourself.`
          : `Take extensions.${target} out of your site.yml, if it's there.`,
      `Its content folder (${r.folder}) and its database tables (${r.tablePrefix}*) were left as they are.`,
      "Commit this Semipress folder and redeploy your site.",
    ].join("\n"));
    return;
  }
  if (sub === "list") {
    if (args.includes("--check")) {
      const stale = await checkRegistries(root);
      if (stale.length) throw new ConfigError(`These generated files don't match extensions.json: ${stale.join(", ")}. Run \`semi extension regenerate\`.`);
    }
    const rows = await listExtensions({ repoRoot: root, contentDir });
    out({ extensions: rows }, rows.length
      ? rows.map((r) => `${r.id}  ${r.package}@${r.version}${r.siteEntry === false ? "  (not turned on in site.yml)" : ""}${r.secrets.length ? `\n  secrets: ${r.secrets.map((s) => s.name).join(", ")}` : ""}`).join("\n")
      : "No extensions installed.");
    return;
  }
  if (sub === "regenerate") {
    await regenerate(root);
    out({}, "Regenerated the extension registry files from extensions.json.");
    return;
  }
  throw new UsageError(`Unknown subcommand: semi extension ${sub}. Run \`semi extension --help\`.`);
}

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

  const { publishContent } = await import("./publish.js");
  const result = await publishContent(contentDir, {
    dryRun,
    onItem: json ? undefined : (kind, item) => console.log(`${kind}: ${item.slug} (${describeAction(item.action, dryRun, item.previousSlug)})`),
  });

  if (json) {
    console.log(JSON.stringify({ ok: true, command: "publish", dryRun, ...result }));
    return;
  }

  for (const w of result.warnings) console.log(`Warning: ${w.source ? `${w.source}: ` : ""}${w.message}`);
  const total = result.summary;
  console.log(
    dryRun
      ? `\nDry run: ${total.wouldSync} item(s) would sync, ${total.wouldRemove ? `${total.wouldRemove} would be removed, ` : ""}${total.unchanged} unchanged. Nothing was written.`
      : `\nDone. ${total.synced} item(s) synced, ${total.removed ? `${total.removed} removed, ` : ""}${total.unchanged} unchanged.`,
  );
}

async function runSchema(args: string[]): Promise<void> {
  const { json, help } = parseFlags(args);
  if (help) {
    console.log(SCHEMA_HELP);
    return;
  }
  const { getSchema, formatSchemaHuman } = await import("./schema.js");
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
    await runSchema(rest);
    return;
  }
  if (command === "studio") {
    const { runStudio } = await import("./studio-command.js");
    await runStudio(rest);
    return;
  }
  if (command === "extension") {
    await runExtension(rest);
    return;
  }
  if (command === "doctor") {
    const { runDoctorCommand } = await import("./doctor/command.js");
    await runDoctorCommand(rest);
    return;
  }
  if (command === "import") {
    const { runImportCommand } = await import("./import/command.js");
    await runImportCommand(rest);
    return;
  }
  if (command === "init") {
    const { runInitCommand } = await import("./init/command.js");
    await runInitCommand(rest);
    return;
  }
  if (command === "migrate") {
    const { runMigrate } = await import("./migrate/command.js");
    await runMigrate(rest);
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
