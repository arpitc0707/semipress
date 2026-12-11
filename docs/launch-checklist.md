# Launch checklist

What has to be true before Semipress is announced publicly: the product,
the docs and the project around them. Tick items as they land, and link the
commit or page.

## Ownership and project files

- [ ] `LICENSE` copyright names the owning company (after the IP assignment)
- [ ] `SECURITY.md`: how to report a vulnerability, and what to expect
- [ ] Code of conduct
- [ ] Issue and pull request templates
- [ ] GitHub Discussions on, for questions and ideas

## Docs

- [ ] README rewritten for newcomers: what Semipress is, who it's for, a
      screenshot, and a quick start
- [ ] `documentation.md` split into user docs and internal notes (migrations
      applied to a hosted project, test counts and implementation history
      move to the internal notes)
- [ ] Getting started from zero: a Supabase project, migrations, Vercel, a
      content folder, the first post
- [ ] Moving from Substack: domain, slugs, redirects, keeping the newsletter
- [ ] Docs site on the Semipress domain

## Setup friction

- [ ] `semi migrate`: applies the core's and installed extensions'
      migrations and records what has run (replaces applying SQL by hand)
- [ ] A starter content folder (a template repo or `npx create-semipress`)
- [ ] `semi doctor`: checks environment variables, the database connection
      and pending migrations, and says how to fix each problem

## Reliability

- [ ] Tests run in CI (GitHub Actions) on every push
- [ ] Tests that depend on one publication's live data move onto fixture
      content (see `roadmap.md`, Testing & tooling)
- [ ] `npm audit` warnings resolved or explained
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
