// cli/src/init/init.ts
// `semi init`: creates a new content folder. See docs/specs/2026-12-11-guided-setup-design.md.
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { UsageError, ValidationError } from "../errors.js";

const run = promisify(execFile);

export type InitOptions = {
  dir: string;
  name: string;
  byline: string;
  /** Add a published "Welcome" post (the fallback when importing a first post fails). */
  welcomePost?: boolean;
  /** Start a local Git history. */
  git?: boolean;
};

export type InitResult = { dir: string; files: string[]; git: "created" | "skipped" | "unavailable" };

export type InitFlags = {
  help: boolean;
  json: boolean;
  contentDir?: string;
  name?: string;
  byline?: string;
  welcomePost: boolean;
  git: boolean;
};

export function parseInitArgs(args: string[]): InitFlags {
  const flags: InitFlags = { help: false, json: false, welcomePost: false, git: true };
  const value = (i: number, flag: string, example: string) => {
    const v = args[i];
    if (!v || v.startsWith("--")) throw new UsageError(`${flag} needs a value, such as ${flag} ${example}`);
    return v;
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--help" || a === "-h") flags.help = true;
    else if (a === "--json") flags.json = true;
    else if (a === "--welcome-post") flags.welcomePost = true;
    else if (a === "--no-git") flags.git = false;
    else if (a === "--content-dir") flags.contentDir = value(++i, a, "~/my-publication");
    else if (a === "--name") flags.name = value(++i, a, '"The Quiet Desk"');
    else if (a === "--byline") flags.byline = value(++i, a, '"Sam Writer"');
    else throw new UsageError(`Unknown option for semi init: ${a}. Run \`semi init --help\`.`);
  }
  return flags;
}

// JSON strings are valid YAML, so this quotes anything safely.
const q = (s: string) => JSON.stringify(s);

function siteYml(name: string, byline: string): string {
  return `# Your site's settings. Every key except site_title and hero is optional.
site_title: ${q(name)}
author: ${q(byline)}
hero:
  headline: ${q(name)}
nav:
  - label: "About"
    href: "/about"
footer:
  copyright: ${q(byline)}
# Where your newsletter signup lives (for example your Substack's /subscribe page).
# subscribe_url: "https://yourname.substack.com/subscribe"
# Your site's address once it has one, with no path.
# site_url: "https://example.com"
`;
}

const aboutPage = (name: string, byline: string) => `---
title: "About"
slug: "about"
description: ${q(`About ${name}`)}
---

${name} is written by ${byline}.

*(Replace this with a few lines about you and what you write about.)*
`;

const welcomePostMd = (name: string) => `---
title: "Welcome to ${name.replace(/"/g, "'")}"
slug: welcome
description: "The first post on this site."
status: published
---

This is a placeholder post so your new site has something on it. Replace it with
your own writing, or delete this folder once you have a post of your own.
`;

const contentClaude = (name: string, byline: string) => `# ${name} content folder

The content for ${name}, written by ${byline} and published with Semipress. The
code and its general rules live in the \`semipress\` folder; read its \`CLAUDE.md\`
for how the system works.

## Rules for the agent
- The writing here is ${byline}'s own. Never write or rewrite their words unless
  they ask. Formatting, metadata and moving content between platforms are fine.
- Publish with \`semi publish\` from the \`semipress\` folder. Run it with
  \`--dry-run\` first and say what it would change.
- Notes about this publication (house style, plans, migration notes) go below.
`;

async function isEmptyOrMissing(dir: string): Promise<boolean> {
  try {
    return (await fs.readdir(dir)).length === 0;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return true;
    throw err;
  }
}

export async function initContentFolder(opts: InitOptions): Promise<InitResult> {
  const name = opts.name.trim();
  const byline = opts.byline.trim();
  if (!name) throw new UsageError("Give your publication a name, such as --name \"The Quiet Desk\".");
  if (!byline) throw new UsageError("Give the name to show as the author, such as --byline \"Sam Writer\".");
  const dir = path.resolve(opts.dir);
  if (!(await isEmptyOrMissing(dir))) {
    throw new ValidationError(
      `${dir} already has files in it. Choose a new or empty folder; semi init never changes an existing one.`,
    );
  }

  const files: Record<string, string> = {
    "site.yml": siteYml(name, byline),
    "pages/about.md": aboutPage(name, byline),
    "CLAUDE.md": contentClaude(name, byline),
    ".gitignore": ".DS_Store\n*.log\n",
    "drafts/.gitkeep": "",
    "assets/.gitkeep": "",
  };
  if (opts.welcomePost) files["posts/welcome/post.md"] = welcomePostMd(name);

  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(dir, rel);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
  }

  let git: InitResult["git"] = "skipped";
  if (opts.git) {
    try {
      await run("git", ["init", "-q"], { cwd: dir });
      await run("git", ["add", "-A"], { cwd: dir });
      await run(
        "git",
        ["-c", "user.name=Semipress", "-c", "user.email=semipress@localhost", "commit", "-q", "-m", "Start the content folder"],
        { cwd: dir },
      );
      git = "created";
    } catch {
      git = "unavailable";
    }
  }
  return { dir, files: Object.keys(files).filter((f) => !f.endsWith(".gitkeep")), git };
}
