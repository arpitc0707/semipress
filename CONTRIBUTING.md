# Contributing to Semipress

Thanks for your interest. Semipress is a small publishing tool, so
the bar for changes is "does this keep it lightweight?". Read `CLAUDE.md` for the
rules that apply to any publication built on it, and `documentation.md` for how
the pieces fit together.

## Before you start

Open an issue first for anything bigger than a bug fix or a typo. It saves you
from building something that doesn't fit the project's scope (no multi-tenancy,
no SaaS features, nothing publication-specific hardcoded in `web/` or `cli/`).

## Conduct and security

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md). Report
security problems privately, as described in [SECURITY.md](SECURITY.md), never in
a public issue.

## Licensing of contributions

Semipress is released under the [MIT license](LICENSE). By contributing, you
agree that your contribution is licensed under the same terms.

We use the [Developer Certificate of Origin](https://developercertificate.org/)
(DCO) instead of a CLA. It confirms that you wrote the code, or otherwise have
the right to submit it under the project's license. Sign off every commit with
`-s`:

```
git commit -s -m "fix(cli): describe your change"
```

This adds a `Signed-off-by: Your Name <you@example.com>` line to the commit
message. Pull requests with unsigned commits can't be merged. To fix one, run
`git rebase --signoff main` and force-push your branch.

## Making a change

- Run the tests for the part you touched (`cli/`, `web/` and `studio/` each have
  their own). Some CLI tests need a Supabase database; point them at a throwaway
  project, never at a publication's live one. Every pull request also runs the
  type checks and the full tests in CI (with a throwaway database).
- Keep commits focused and use conventional prefixes (`fix(cli):`, `feat(web):`,
  `docs:`).
- Don't commit content, secrets or `.env` files.
