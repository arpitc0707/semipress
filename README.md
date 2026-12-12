# semipress
A local-first publishing system that helps you write and publish, with built-in workflows to automate the publishing process.

Built first for Substack writers who want their own website, with their own
design, URLs and data, while keeping Substack for the newsletter. Readers
subscribe on your site and land on your Substack signup page; your posts keep
their `/p/<slug>` URLs.

All writing lives as Markdown/YAML files in a separate content folder. The
`semi` CLI syncs them one way into Supabase, and the Next.js site reads from
Supabase. See [`CLAUDE.md`](CLAUDE.md) for the non-negotiables and stack,
[`documentation.md`](documentation.md) for how the built parts work, and
[`roadmap.md`](roadmap.md) for deferred work.

## Start here: set it up with Claude

You don't need a technical background. You need a Mac, a free
[Supabase](https://supabase.com) account (it holds your site's published copy,
and it's yours) and [Claude Code](https://claude.com/claude-code).

1. Make an empty folder named after your publication, for example `The Quiet Desk`
   in your Documents. Everything for your publication will live in it.
2. Open Claude Code in that folder.
3. Paste this and press Enter:

> I'm a writer, not a developer, and I want to set up Semipress, an open-source
> publishing tool, on my Mac. This folder is empty and is where everything will
> live. Download Semipress from https://github.com/semipress/semipress.git into a
> folder called `semipress` here (if Git isn't installed, tell me how to install
> it). Then read `semipress/.claude/skills/semipress-setup/SKILL.md` and follow it
> with me, one step at a time, in plain language. Never ask me to type or paste a
> password or key into this chat: I'll put those in a file myself.

Claude walks you through it: it installs what's needed, you create your Supabase
project and paste its keys into a file yourself (Claude never sees them), and it
brings over one of your published posts so you can see it on your own site, with
the Studio to edit it. Nothing goes on the internet yet. If you stop halfway, open
Claude Code in the same folder and say "continue setting up Semipress".

## Getting started yourself

The steps below are what Claude does for you. You can follow them yourself, or
hand this guide to your agent and work through it together: it can run each step
and explain anything that fails.

You need Node.js 22.9 or newer, Git, and a free [Supabase](https://supabase.com)
project. (If a command stops with `bad option: --env-file-if-exists`, your
Node.js is older than 22.9: install a current one from https://nodejs.org.)

**1. Clone and install.**

```bash
git clone https://github.com/semipress/semipress.git
cd semipress
npm ci
npx playwright install chromium   # renders diagrams to PNG
```

**2. Set up the database.** After step 3 below (your credentials), run
`npm run semi -- migrate`. It creates the tables in your Supabase project and
remembers what it applied, so updating later is the same command. If something
doesn't work at any point, run `npm run semi -- doctor`: it checks your setup and
tells you what to fix.

**3. Add your credentials.** Copy `cli/.env.example` to `cli/.env` and
`web/.env.example` to `web/.env.local`, then fill in the values. Each example
file says where to find them. Both real files are gitignored.

**4. Create a content folder.** Keep it outside this repo, for example
`~/my-publication`. The smallest one that publishes is a `site.yml` and one post:

```yaml
# ~/my-publication/site.yml
site_title: My Publication
hero:
  headline: Notes on things I'm learning
  subheadline: A new post every week      # the publication description, under the headline
nav:
  - label: About
    href: /about
creator_bio: I write about what I build.  # optional, Markdown
subscribe_url: https://yourname.substack.com/subscribe   # optional: shows a subscribe box
```

```markdown
---
title: Hello, world
slug: hello-world
status: published
---

My first post.
```

Save the post as `~/my-publication/posts/hello-world/post.md`. Run
`npm run semi -- schema` to see every field you can add.

**5. Check, then publish.** From the repo root:

```bash
npm run semi -- publish --content-dir ~/my-publication --dry-run
npm run semi -- publish --content-dir ~/my-publication
```

The dry run validates everything and lists what would change without writing
anything. Expect:

```
site: site (would sync)
post: hello-world (would sync)

Dry run: 2 item(s) would sync, 0 unchanged. Nothing was written.
```

The second command publishes them.

**6. Run the site.**

```bash
cd web
npm run dev
```

Open http://localhost:3000 to see your homepage and post.

**7. Write in the Studio.**

```bash
npm run semi -- studio --content-dir ~/my-publication
```

A local editor for posts: a form for the details, a Markdown body with a live
preview, and a Publish button. See
[`documentation.md`](documentation.md#the-studio).

`npm run semi -- <command>` is how you run the `semi` CLI from this repo, so
wherever the docs or `--help` say `semi publish`, type
`npm run semi -- publish`. It loads `cli/.env` for you. See
[`documentation.md`](documentation.md#the-semi-cli) for what the output means.

## Using Claude Code

Semipress is built to be run with [Claude Code](https://claude.com/claude-code).
Open this repo in Claude Code and ask in plain language, for example "do a dry
run of my content folder at ~/my-publication, then publish it if it looks
right". The repo's
[`semipress-cli` skill](.claude/skills/semipress-cli/SKILL.md) tells Claude
the commands, the safe dry-run-first workflow and how to read the results, and
[`CLAUDE.md`](CLAUDE.md) gives it the project's rules. The same goes for setup:
Claude can walk you through steps 1 to 7 above and explain anything that fails.

## Repo layout

- `cli/` — the `semi` CLI: parses Markdown, renders diagrams to PNG, syncs
  posts, pages, series, and `site.yml` (site title, hero, nav, creator bio, footer) to Supabase.
- `web/` — the public Next.js site: homepage, post pages, series pages,
  generic pages, navbar, subscribe box.
- `studio/` — the Studio: a local Next.js app for editing and publishing
  posts, started with `semi studio`.
- `supabase/migrations/` — the schema, applied with `semi migrate`.
- `docs/specs/` — design specs: what each feature does and why, written before it's built.

## Status

Built: content pipeline and schema, the public site (homepage, `/p/<slug>`,
`/series/<slug>`, `/<slug>` pages), and a custom subscribe box that hands off
to Substack (or any newsletter provider with a subscribe URL), and the
Studio's first slice (writing and publishing posts). Not built yet: the rest
of the Studio, readers/comments, Copy for Substack, and configurable redirects
for your old Substack URLs (see [`roadmap.md`](roadmap.md)). Tests: `npm test`
in `cli/` and `web/` (DB-gated: they run against the Supabase project in your
env files and need at least one published post in a series; the CLI tests
write to it, so use a throwaway project) and
`npm run test:e2e` in `web/`.

## Using `semi` with agents

The `semi` CLI (in `cli/`) is agent-friendly: every command supports
`--json` for machine-readable output and `--help` for usage, `semi publish`
supports `--dry-run` to preview changes before writing anything, and
failures exit with a distinct code per failure type (bad input, invalid
content, missing config, network error, conflict) instead of a bare `1`.
Run `semi schema --json` to get the content model (required fields,
directives, reserved slugs) without reading any docs.

If you're Claude Code working in this repo, see
[`.claude/skills/semipress-cli/SKILL.md`](.claude/skills/semipress-cli/SKILL.md)
for the full command reference, JSON shapes, exit codes, and the
recommended dry-run-then-publish workflow.

## License

[MIT](LICENSE). The license covers this repository's code. Content in a
publication's own content folder (posts, diagrams, images) belongs to its
author, and the "Semitechnicals" name and logo are not licensed for reuse.

Contributions are accepted under the same license, with a DCO sign-off on each
commit. See [CONTRIBUTING.md](CONTRIBUTING.md), the
[Code of Conduct](CODE_OF_CONDUCT.md) and the [security policy](SECURITY.md).
