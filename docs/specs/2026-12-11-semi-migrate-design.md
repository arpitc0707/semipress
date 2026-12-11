# semi migrate

Status: built. Date: 2026-12-11.

## Goal

One command that brings a database to the schema this version of Semipress
expects, for a writer who has never touched SQL. Today a new project applies the
SQL files in `supabase/migrations/` by hand, and an extension's files are printed
for the writer to apply too. `semi migrate` replaces that: it applies what is
missing, in order, remembers what it applied, and refuses to let `semi publish`
run against a database that is behind.

It is also the schema version a hosted web tier can check before it moves to a
new release.

## Decisions

- **Its own tracking table**, `semipress_migration`, in the writer's database.
  Works with any Postgres and the connection string the CLI already uses; it does
  not depend on Supabase's CLI or its file naming.
- **Existing databases are baselined explicitly**, once, with
  `semi migrate --baseline`. Nothing is guessed from the schema.
- **`semi publish` stops when a tracked database is behind**, with a clear
  message. A database that isn't tracked yet only gets a hint, so nobody who set
  up before this command exists is broken.
- **Forward only.** There are no down migrations; a fix is a new migration.
- **Contract migrations are held back on databases in use** (section 5), so the
  two-step pattern for removing something the deployed site still reads keeps
  working.
- **The schema starts from one file.** On 2026-12-11 the first seventeen
  migrations were squashed into `0001_initial_schema.sql`, checked against both a
  database built from the old chain and the hosted project. Migrations are only
  ever added from here, and never edited once applied.

## Scope

In: the command and its flags; discovery of core and extension migrations; the
tracking table; applying in transactions; baseline; held-back contract
migrations; the `semi publish` check; human and `--json` output; docs, the
`semipress-cli` skill, `semi extension add` output, and CI using it.

Not in: down migrations or rollback; working alongside `supabase db push`;
interactive prompts; a migrate button in the Studio; the hosted web tier's
version check (the tracking table makes it possible later).

## 1. The command

```
semi migrate [--dry-run] [--json]
semi migrate --baseline [--through NNNN] [--dry-run] [--json]
semi migrate --baseline --extension <id> [--extension <id>] [--dry-run] [--json]
semi migrate --contract [--dry-run] [--json]
```

- Semipress's own folder is found from the checkout; when the code is bundled
  (the Studio) it walks up from the working directory, so the publish check works
  there too.
- It reads `SUPABASE_DB_URL` like the other commands (from `cli/.env` through
  `npm run semi`). It needs no content folder. It never prints the connection
  string.
- No flag: apply every pending migration, stopping before the first held-back
  contract migration.
- `--dry-run`: list what would be applied and what is held back; write nothing,
  not even the tracking table.
- `--contract`: also apply held-back contract migrations (and everything after
  them).
- `--baseline`: section 6; with `--dry-run` it lists what it would mark and writes nothing.
- `--baseline --extension <id>`: section 6.
- Added to `semi --help` and given its own `--help`.

## 2. Which migrations

- **Core**: `supabase/migrations/*.sql` in the Semipress folder (found with the
  same `repoRoot()` the extension commands use).
- **Extensions**: `migrations/*.sql` inside each installed extension's package, in
  the order of `extensions.json`, after core. Installed, not enabled: the tables
  are harmless when unused, and enabling later then just works.
- A file name must be `NNNN_description.sql` (four digits, then lowercase letters,
  digits and underscores). Anything else in a migrations folder is an error naming
  the file. So is a file with its own `begin`, `commit` or `rollback`, or a
  `create index concurrently`: each migration already runs in its own
  transaction. Two files with the same number in one source are an error. Gaps in
  the numbering are fine.
- Each migration is identified by its **source** (`core`, or the extension's id)
  and its **name** (the file name without `.sql`).
- Order: core by number, then each extension by number, in `extensions.json`
  order.

## 3. The tracking table

```sql
create table if not exists semipress_migration (
  source     text not null,
  name       text not null,
  checksum   text not null,
  applied_at timestamptz not null default now(),
  primary key (source, name)
);
alter table semipress_migration enable row level security;  -- no policies: the public key can't read it
```

`semi migrate` creates it itself (not from a migration file, and always as
`public.semipress_migration`) the first time it applies something or baselines. `checksum` is the SHA-256
of the file with line endings normalised to `\n`.

## 4. Applying

For each pending migration, in order, in its own transaction:

1. Take a transaction-level advisory lock, so two runs at once (an agent and CI,
   say) can't both apply the same migration.
2. Check again that its row isn't there.
3. Run the file's SQL.
4. Insert its tracking row.
5. Commit.

If the SQL fails, that migration is rolled back, the run stops, earlier
migrations stay applied, and the error names the source, the file and the
database's message. Migrations must be safe inside a transaction (no
`create index concurrently`, no `begin` or `commit` of their own); this is
documented for extension authors.

Warnings (printed, never blocking):

- **Changed after it was applied**: a recorded checksum differs from the file.
  The database already ran the old version, so there is nothing to re-run, but
  someone edited an applied migration.
- **Recorded but missing**: a tracking row has no file. Rows of a source that is
  no longer installed (a removed extension) are left alone, without a warning.
- **Applied out of order**: a pending file is numbered lower than one already
  applied in its source.

## 5. Contract migrations

Some changes remove something the deployed site still reads (renaming a column,
for example). They are done in two steps: an **expand** migration adds the new
thing and keeps the old; the site that uses the new thing is deployed; then a
**contract** migration drops the old thing. Applying both together would break
the live site in between.

A migration whose first line is `-- semipress: contract` is a contract migration.

- On a database **in use**, `semi migrate` stops before it and reports it as
  waiting. `semi migrate --contract` applies it and everything after.
- **In use** means the tracking table already has at least one row when the run
  starts. On a brand-new database (no tracking table) nothing is held back,
  because no site is running against it yet, so new writers never need a second
  command.
- Held-back migrations are not "pending" for the `semi publish` check.

## 6. Baseline

For a database whose migrations were applied by hand before this command existed.

```
semi migrate --baseline [--through 0001]
```

- Lists the core migrations it will mark, then records them as applied, with
  their current checksums, **without running any SQL**. `--through NNNN` marks
  only the files numbered up to NNNN, for a database that is partly up to date;
  the next `semi migrate` applies the rest.
- By default core only: extensions are installed with `semi extension add`,
  which tells the writer to run `semi migrate`, so they normally have no
  hand-applied migrations. For an extension whose migrations *were* applied by
  hand, `semi migrate --baseline --extension <id>` (repeatable) marks just that
  extension's migrations. It needs a database that is already tracked (baseline
  core first) and skips ones already recorded.
- The tracking table and the rows are written in one transaction, so a failure
  can't leave an empty table behind. A tracking table with no rows counts as
  untracked everywhere (the legacy-database guard and the publish check).
- Refuses when the database has no Semipress tables (it looks new: run plain
  `semi migrate`), and when the tracking table already has rows.

A plain `semi migrate` on a database that has Semipress tables but no tracking
table stops with a message: "This database already has Semipress tables but isn't
tracked yet. If it was set up from the migration files, run
`semi migrate --baseline` once." This avoids a confusing "relation already
exists" error halfway through.

## 7. The `semi publish` check

Before it syncs anything (including `--dry-run`, and the Studio's Update site,
which calls the same function), `publishContent` checks the migration state.
With no `SUPABASE_DB_URL` set the check is skipped, so content validation
errors still come first and the first step that needs the database reports the
missing variable as before:

- **Tracked and behind** (non-contract migrations pending): stop with exit code 4
  (config error): "The database is behind this version of Semipress: 2 migrations
  pending (core/0002_..., hello/0001_note). Run `npm run semi -- migrate`, then
  publish again." At most five names are listed.
- **No Semipress tables at all** (a database that was never set up): stop with
  exit code 4: "This database has no Semipress tables yet. Run
  `npm run semi -- migrate` to set it up, then publish again." Without this the
  writer would see a raw "relation does not exist" error.
- **Not tracked**: continue, with a warning: "This database isn't tracked by
  `semi migrate` yet. Run `semi migrate --baseline` once so updates can be
  applied safely."
- **Tracked and up to date**, or only held-back migrations waiting: continue.

## 8. Output and exit codes

Human output, one line per migration, then a summary:

```
core/0001_initial_schema    applied
hello/0001_note             applied
Applied 2 migrations.
```

`--dry-run` says `would apply`; held-back ones are listed as `waiting`, followed
by one line explaining that `semi migrate --contract` applies them once the new
site is deployed.
Warnings print as `Warning: ...`.

`--json`: `{ "ok": true, "command": "migrate", "mode": "apply" | "baseline",
"dryRun": boolean, "tracked": boolean, "applied": [{ "source", "name" }],
"pending": [...], "heldBack": [...], "warnings": [{ "message" }] }`.

Exit codes follow the other commands: 0 success; 2 usage error; 4 config error
(missing `SUPABASE_DB_URL`, a badly named file, an untracked database that needs
`--baseline`, publish blocked by pending migrations); 5 a database or network
error, including a migration whose SQL failed.

## 9. Changes elsewhere

- `semi extension add` ends with "Run `npm run semi -- migrate` to create its
  tables" instead of printing file paths; `semi extension list --json` keeps
  listing them.
- README step 2 and the `documentation.md` database and extension sections
  describe `semi migrate`; the manual routes (Supabase CLI, SQL editor) are
  removed from the README, since they bypass tracking.
- `documentation.md` "Writing an extension" explains numbering, the transaction
  rule and the contract marker.
- `CLAUDE.md` rule: never edit an applied migration, add a new one; use the
  contract marker for a change that removes something the deployed site reads.
- The `semipress-cli` skill documents the command and its JSON.
- The web site's "Email settings unavailable (is the database up to date?)"
  message becomes "(run `semi migrate`?)".
- CI creates its test database with `semi migrate` (after the `storage.buckets`
  stub), so every run exercises it.

## 10. Tests

Unit, no database:

- discovery: valid and invalid names, duplicate numbers, gaps, ordering across
  core and several extensions;
- checksum: stable across CRLF and LF;
- the contract marker is read from the first line only.

Against a throwaway Postgres (gated by `SUPABASE_DB_URL`, as the other DB tests):

- a fresh database gets every migration, and a second run does nothing;
- a failing migration is rolled back, the run stops, earlier ones stay applied;
- an extension's migrations run after core, in `extensions.json` order;
- baseline: marks without running SQL; `--through`; refuses an empty database;
  refuses an already tracked one;
- a plain `migrate` on a legacy untracked database stops with the baseline
  message;
- a changed file, a missing file and an out-of-order file each warn;
- contract: held back on a database in use, not held back on a fresh one,
  applied by `--contract`, and ignored by the publish check;
- the publish check: stops when tracked and behind, warns when untracked,
  passes when current;
- two runs at once apply each migration once (advisory lock).

## 11. Rollout

1. Build and merge `semi migrate` with its tests, docs and the CI change.
2. Baseline the hosted project: `semi migrate --baseline --dry-run`, then
   `semi migrate --baseline`, then `semi migrate` (which should say the database
   is up to date). A plain `semi migrate --dry-run` on a database set up by hand
   stops with the "isn't tracked yet" message, so it isn't the first check. The
   project already matches `0001_initial_schema.sql`.
3. From then on its updates are `semi migrate`.
