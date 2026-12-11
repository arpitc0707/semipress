// cli/src/import/command.ts
// `semi import`: flags and output. See docs/specs/2026-12-11-guided-setup-design.md.
import { UsageError } from "../errors.js";
import { downloadImage, fetchPage, renderPage } from "./fetch-page.js";
import { importPost, type ImportReport } from "./import-post.js";

export const IMPORT_HELP = `semi import — bring one of your own published posts into your content folder

Usage:
  semi import <url> --content-dir <path> [--slug <slug>] [--draft] [--json]

Reads a public post from its link (Substack, Beehiiv, Ghost, WordPress, your own
blog: any page anyone can open), and writes it as posts/<slug>/post.md with its
pictures stored beside it. Formatting is converted; your words are never changed.
Buttons, subscribe forms and embeds can't come across; the result lists each one.
Use it for your own writing only.

Options:
  --content-dir <path>   Required. Your content folder (the one with site.yml).
  --slug <slug>          Name the post's folder and address yourself (default: the post's own).
  --draft                Import as a draft instead of a published post.
  --json                 Print a single machine-readable JSON result.
  --help, -h             Show this help.

Example:
  npm run semi -- import https://yourname.substack.com/p/my-best-post --content-dir ~/my-publication

Then run \`semi publish --content-dir <path> --dry-run\` to see it on your site.

Exit codes:
  0 success   2 usage error   3 the post can't be imported (paid-only, no article found, already exists)   5 the page couldn't be reached`;

export type ImportFlags = { help: boolean; json: boolean; url?: string; contentDir?: string; slug?: string; draft: boolean };

export function parseImportArgs(args: string[]): ImportFlags {
  const flags: ImportFlags = { help: false, json: false, draft: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--help" || a === "-h") flags.help = true;
    else if (a === "--json") flags.json = true;
    else if (a === "--draft") flags.draft = true;
    else if (a === "--content-dir" || a === "--slug") {
      const v = args[++i];
      if (!v || v.startsWith("--")) throw new UsageError(`${a} needs a value, such as ${a === "--slug" ? "--slug my-post" : "--content-dir ~/my-publication"}`);
      if (a === "--slug") flags.slug = v;
      else flags.contentDir = v;
    } else if (a.startsWith("-")) throw new UsageError(`Unknown option for semi import: ${a}. Run \`semi import --help\`.`);
    else if (flags.url) throw new UsageError(`semi import takes one link, but got a second: ${a}`);
    else flags.url = a;
  }
  return flags;
}

export function formatReport(r: ImportReport): string[] {
  const lines = [`Imported "${r.title}" as ${r.status === "draft" ? "a draft" : "a published post"}: ${r.file}`];
  lines.push(`  ${r.words} words${r.date ? `, dated ${r.date.slice(0, 10)}` : ""}${r.platform === "substack" ? ", read as a Substack post" : ""}.`);
  if (r.images.saved.length) lines.push(`  ${r.images.saved.length} ${r.images.saved.length === 1 ? "image" : "images"} saved next to the post.`);
  for (const k of r.images.kept) lines.push(`  ! An image ${k.reason}; it still points at ${k.source}`);
  if (r.dropped.length) {
    lines.push("  Left out (they don't come across):");
    for (const d of r.dropped) lines.push(`    - ${d}`);
  }
  lines.push("", `Next: run \`semi publish --content-dir <your folder> --dry-run\` to see what would go on your site, and read the post once to check it.`);
  return lines;
}

export async function runImportCommand(args: string[]): Promise<void> {
  const flags = parseImportArgs(args);
  if (flags.help) {
    console.log(IMPORT_HELP);
    return;
  }
  if (!flags.url) throw new UsageError("semi import needs the link to a post, such as: semi import https://yourname.substack.com/p/my-post --content-dir ~/my-publication");
  if (!flags.contentDir) throw new UsageError("semi import needs --content-dir, such as --content-dir ~/my-publication");

  const report = await importPost(
    { url: flags.url, contentDir: flags.contentDir, slug: flags.slug, draft: flags.draft },
    { fetchPage: (u) => fetchPage(u), downloadImage: (u) => downloadImage(u), renderPage },
  );
  if (flags.json) console.log(JSON.stringify({ ok: true, command: "import", ...report }));
  else for (const line of formatReport(report)) console.log(line);
}
