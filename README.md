# semipress
A local-first publishing system that helps you write, publish, and grow your audience.

All writing lives as Markdown/YAML files in a separate content folder. The
`semi` CLI syncs them one way into Supabase, and the Next.js site reads from
Supabase. See [`CLAUDE.md`](CLAUDE.md) for the non-negotiables and stack,
[`documentation.md`](documentation.md) for how the built parts work, and
[`roadmap.md`](roadmap.md) for deferred work.

## Repo layout

- `cli/` — the `semi` CLI: parses Markdown, renders diagrams to PNG, syncs
  posts, pages, series, and `site.yml` (site title, hero, nav, bio, footer) to Supabase.
- `web/` — the public Next.js site: homepage, post pages, series pages,
  generic pages, navbar, subscribe box.
- `supabase/migrations/` — the schema, applied to the hosted project.

## Status

Built: content pipeline and schema, the public site (homepage, `/p/<slug>`,
`/series/<slug>`, `/<slug>` pages), and a custom subscribe box that hands off
to an external newsletter provider (Substack in the reference setup). Not built yet: the Studio, readers/comments, email tooling, and
the launch redirects. Tests: `npm test` in `cli/` and `web/` (DB-gated, run
against the live Supabase project) and `npm run test:e2e` in `web/`.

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
