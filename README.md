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

## Getting started

This guide assumes you're comfortable with a terminal, Git, Node.js and npm,
and environment variables. New to these? Paste this into Claude (or any AI
assistant) and work through it before you start:

```text
I want to set up Semipress, an open-source publishing tool, on my Mac. I'm
new to the terminal and developer tools. Teach me just enough to follow its
setup guide: opening a terminal and moving between folders, what Git is and
how to clone a repository, what Node.js and npm are and how to install them,
and what environment variables and .env files are and why secrets stay out
of Git. Keep each part short, give me a command to try for each, and check
my understanding before moving on.
```

You need Node.js 22.9 or newer, Git, and a free [Supabase](https://supabase.com)
project.

**1. Clone and install.**

```bash
git clone https://github.com/arpitc0707/semipress.git
cd semipress
npm ci
npx playwright install chromium   # renders diagrams to PNG
```

**2. Set up the database.** Apply the SQL files in `supabase/migrations/` to
your Supabase project in order (`0001` first), either with the Supabase CLI
(`supabase link`, then `supabase db push`) or by pasting each file into the
dashboard's SQL editor.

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
- `supabase/migrations/` — the schema, applied to the hosted project.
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
commit. See [CONTRIBUTING.md](CONTRIBUTING.md).
