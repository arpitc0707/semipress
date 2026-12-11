# semi doctor

Status: built. Date: 2026-12-11.

## Goal

One command that answers "is my setup working, and if not, what do I do?" for a
writer who has never used a terminal. It checks the tools, the credentials, the
database and the migrations, and for everything that is wrong it says what is
wrong in plain words and the exact thing to do about it. A coding agent can run
it and act on the answer; the guided setup ends with it.

## Decisions

- **Read-only.** It never changes anything: it doesn't apply migrations, edit
  files or install tools. It tells you the command that does.
- **Never prints a secret.** Variables are reported by name, the database by its
  host, and a value that is still the example placeholder is called out without
  showing it.
- **Works with a broken setup.** Every check runs on its own and catches its own
  failure; a missing variable skips the checks that need it instead of crashing.
- **Failures versus warnings.** A *failure* is something that stops Semipress
  working (exit code 4). A *warning* is something optional or only needed for
  part of it (Chromium for diagrams, Claude Code for the Studio's AI helpers, Git
  for the Studio's commit and push, `web/.env.local` for running the site on this
  computer). Warnings don't change the exit code.

## Scope

In: the checks below, human and `--json` output, exit codes, docs, skill.

Not in: fixing things (`--fix`), checking the web host's settings (doctor can't
see them), checking Stripe or any extension's own secrets, network speed.

## 1. The command

```
semi doctor [--content-dir <path>] [--json]
```

Run as `npm run semi -- doctor`, which loads `cli/.env`. `--content-dir` adds a
check of the content folder. `--help` prints usage.

## 2. The checks

Each check reports `ok`, `warn`, `fail` or `skip`, with a one-line detail and,
unless `ok`, a fix.

| Check | Fails or warns when | Fix it names |
| --- | --- | --- |
| **Node.js** | Older than 22.9 (fail). Through `npm run semi` an older Node stops with `bad option: --env-file-if-exists` before doctor runs, which the README explains | Install a current Node.js |
| **Git** | Not installed (warn) | Install Git; the Studio needs it to commit and push |
| **Chromium** | Playwright's Chromium isn't installed (warn) | `npx playwright install chromium` |
| **Claude Code** | No `claude` command (warn) | Install it; the Studio's Suggest metadata and Make diagram use it |
| **Credentials (`cli/.env`)** | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_DB_URL` is missing, empty, still the example value, or not shaped right (fail) | Copy `cli/.env.example` and where to find each value |
| **Site credentials (`web/.env.local`)** | The file or `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` is missing (warn) | Copy `web/.env.example`; on a host these are host settings |
| **Database** | Can't connect (fail), explained: wrong password, host not found (and the IPv6 hint for `db.….supabase.co`), refused or timed out (and "is the project paused?"), database not found | The matching fix |
| **Supabase API** | `SUPABASE_URL` unreachable, or the service role key is rejected (fail) | Check the URL and key; restore a paused project |
| **Migrations** | No Semipress tables (fail: run `semi migrate`); tables but not tracked (warn: `semi migrate --baseline`); behind (fail: `semi migrate`); contract migrations waiting (warn: `semi migrate --contract` after deploying); changed or missing files (warn) | The command |
| **Extensions** | The generated registry doesn't match `extensions.json` (fail) | `semi extension regenerate` |
| **Content folder** | Only with `--content-dir`: missing folder, no or invalid `site.yml`, an extension entry that isn't installed (fail) | The file and what to change |

Checks that need the database or the credentials are `skip` (with the reason)
when those are missing or failed (a failed credentials check skips the database,
API and migrations checks), so one mistake doesn't produce a wall of
follow-on errors.

## 3. Output

```
Semipress doctor

  ✓ Node.js              24.15.0
  ✓ Git                  2.45.0
  ! Chromium             Not installed. Diagrams are rendered with it.
                         Fix: npx playwright install chromium
  ✓ Credentials          3 of 3 variables set (cli/.env)
  ✓ Database             Connected to db.abcd.supabase.co
  ✓ Supabase API         Reachable
  ✗ Migrations           2 migrations pending (core/0002_x, hello/0001_note)
                         Fix: npm run semi -- migrate

1 problem to fix, 1 warning.
```

`✓` ok, `!` warning, `✗` failure, `-` skipped. The last line is "Everything
needed looks good." when there are no failures and no warnings.

`--json`: `{ "ok": boolean, "command": "doctor", "checks": [{ "id", "title",
"status", "detail", "fix"? }], "summary": { "ok", "warn", "fail", "skip" } }`,
where `ok` is true when nothing failed.

Exit code 0 when nothing failed, 4 (config error) when at least one check
failed, 2 for a usage error.

## 4. Tests

- Each check against faked tools, files, environment and connections: every
  status, every message and fix, and that no secret value ever appears in the
  output.
- The database error explanations for each error shape.
- Skipping: no credentials skips the database, API and migrations checks.
- The migrations check against real databases (empty, set up by hand, behind,
  current, contract waiting) on a throwaway Postgres.
- Output formatting, the summary line and the JSON shape.

## 5. Docs

README ("if something doesn't work, run `npm run semi -- doctor`"),
`documentation.md` (the command and each check), the `semipress-cli` skill, the
launch checklist tick, and the roadmap follow-ups for `semi migrate` that doctor
now covers (the waiting contract migrations).
