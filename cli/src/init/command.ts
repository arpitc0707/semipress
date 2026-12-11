// cli/src/init/command.ts
// `semi init`: flags and output. See docs/specs/2026-12-11-guided-setup-design.md.
import { UsageError } from "../errors.js";
import { initContentFolder, parseInitArgs } from "./init.js";

export const INIT_HELP = `semi init — create a new content folder for your publication

Usage:
  semi init --content-dir <path> --name <publication name> --byline <your name> [--welcome-post] [--no-git] [--json]

Creates a folder with a site.yml, an About page, a CLAUDE.md for your agent and
the folders for drafts and images, then starts a local Git history (no remote).
It only works on a new or empty folder and never changes an existing one.

Options:
  --content-dir <path>   Required. Where to create the folder.
  --name <text>          Required. Your publication's name.
  --byline <text>        Required. The author name shown on the site.
  --welcome-post         Also add a published placeholder post.
  --no-git               Don't start a Git history.
  --json                 Print a single machine-readable JSON result.
  --help, -h             Show this help.

Example:
  npm run semi -- init --content-dir ~/my-publication --name "The Quiet Desk" --byline "Sam Writer"

Exit codes:
  0 success   2 usage error   3 the folder isn't empty`;

export async function runInitCommand(args: string[]): Promise<void> {
  const flags = parseInitArgs(args);
  if (flags.help) {
    console.log(INIT_HELP);
    return;
  }
  if (!flags.contentDir) throw new UsageError("semi init needs --content-dir, such as --content-dir ~/my-publication");
  if (!flags.name) throw new UsageError('semi init needs --name, such as --name "The Quiet Desk"');
  if (!flags.byline) throw new UsageError('semi init needs --byline, such as --byline "Sam Writer"');

  const result = await initContentFolder({
    dir: flags.contentDir,
    name: flags.name,
    byline: flags.byline,
    welcomePost: flags.welcomePost,
    git: flags.git,
  });

  if (flags.json) {
    console.log(JSON.stringify({ ok: true, command: "init", ...result }));
    return;
  }
  console.log(`Created your content folder at ${result.dir}`);
  for (const f of result.files) console.log(`  ${f}`);
  if (result.git === "created") console.log("Started a local Git history (nothing is sent anywhere).");
  if (result.git === "unavailable") console.log("Git isn't available, so no history was started. Run `semi doctor` to see how to install it.");
  console.log(`\nNext: add your first post, then run \`semi publish --content-dir ${result.dir} --dry-run\`.`);
}
