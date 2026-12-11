# Launch checklist

What has to be true before Semipress is announced publicly: the product,
the docs and the project around them. Tick items as they land, and link the
commit or page.

## Setup for writers with no technical background

The biggest barrier to adoption. Today, setup means a database project, a
migration, a hosting account, environment variables and a terminal.

- [x] Guided setup (an agent skill, `.claude/skills/semipress-setup/`): the
      writer pastes a prompt from the README into Claude Code and is walked,
      in plain language and macOS first, from nothing to their own site and
      Studio running locally with one of their own posts imported. Secrets are
      typed into the `.env` files by the writer, never into the chat. Written
      and checked piece by piece; **still to do: a full run on a clean Mac
      account, and an independent review**
- [ ] Fewer accounts and steps: look at one provider instead of several, or a
      one-click deploy, and cut every step an agent can't do for the writer

## Moving from Substack

- [x] Images inside posts: stored next to the post and uploaded when you publish
      (so a migrated post doesn't keep pointing at Substack's servers)
- [x] `semi import <url>`: one post from any public link (Substack adapter
      first) as Markdown with its images. The migration skill below builds on it
- [ ] Migration skill: an agent skill that turns a Substack export into a content
      folder: public posts as Markdown with the same slugs, dates, titles and
      descriptions; images downloaded and stored with each post; links between
      posts pointed at the new addresses; Substack's buttons and embeds converted
      or dropped; and a report of anything it couldn't convert. The result is
      checked with `semi publish --dry-run`
- [ ] Domain and redirects: a step-by-step cutover, tested on a real publication

## Ownership and project files

- [ ] `LICENSE` copyright names the owning company (after the IP assignment)
- [x] `SECURITY.md`: how to report a vulnerability, and what to expect
- [x] Code of conduct (reports go through GitHub's private reporting until the
      project has its own address)
- [x] Issue and pull request templates
- [x] GitHub Discussions on, for questions and ideas

## Docs

- [ ] README rewritten for writers with no technical background: what
      Semipress is, who it's for, a screenshot, and a quick start
- [ ] `documentation.md` split into user docs and internal notes (migrations
      applied to a hosted project, test counts and implementation history
      move to the internal notes)
- [ ] Getting started from zero: a Supabase project, migrations, Vercel, a
      content folder, the first post
- [ ] Moving from Substack: domain, slugs, redirects, keeping the newsletter
- [ ] Docs site on the Semipress domain

## Setup friction

- [x] `semi migrate`: applies the core's and installed extensions'
      migrations and records what has run (replaces applying SQL by hand)
- [x] A starter content folder: `semi init` creates it (name and byline in, a
      valid `site.yml`, About page, `CLAUDE.md` and local Git history out)
- [x] `semi doctor`: checks environment variables, the database connection
      and pending migrations, and says how to fix each problem

## Reliability

- [x] Tests run in CI (GitHub Actions) on every push
- [ ] Tests that depend on one publication's live data move onto fixture
      content (see `roadmap.md`, Testing & tooling)
- [x] `npm audit` warnings resolved or explained (two moderate build-time
      findings are explained in `roadmap.md`)
- [ ] Security pass on the Studio

## Releases

- [ ] Version 0.1.0 tagged, with release notes and a `CHANGELOG.md`
- [ ] `@semipress/extension-api` published to npm

## Showcase

- [ ] A real publication running on Semipress (the "Before a publication
      goes live" list in `roadmap.md`)
- [ ] Screenshots, or a short demo of writing and publishing a post

## Domain

- [ ] Domain registered
- [ ] Landing page
