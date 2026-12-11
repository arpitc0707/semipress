# Guided setup for writers: design

Status: design agreed in conversation 2026-12-11; spec awaiting review. Nothing built yet.

## Goal

A writer with no technical background, on a Mac, goes from nothing to **their own site and Studio running on their computer, showing one of their own posts**, in one session with Claude Code. They need only a Supabase account and Claude. Deploying, a custom domain and a full Substack import are later stages.

This serves the AI philosophy: the agent does the technical work, says plainly what it is doing, keeps the writer in control, and never writes their words.

## Decisions (agreed by Arpit)

1. **First session ends with the site and Studio running locally.** Needs Supabase and Claude only. Each stage ends by running `semi doctor`.
2. **Entry is a paste-in prompt** in the README (later the landing page), pasted into Claude Code opened in an empty place.
3. **Secrets are typed by the writer into the `.env` files.** The agent never asks for them in chat and never reads the files. `semi doctor` verifies. The repo ships a Claude Code setting that blocks reading `.env` files.
4. **macOS first.** Windows and Linux later.
5. **The first post is imported, not written.** The writer pastes the link to one of their own existing posts and the agent imports it. This shows that a writer need not write Markdown in the Studio, and gives a taste of migrating. The importer is **not Substack-only**: any public post link works, with a platform adapter (Substack first) where it improves quality.

## Recommendations still to confirm (not decisions)

- The agent asks three plain questions before creating the content folder: publication name, one-line description, byline name.
- Always use Supabase's **Session pooler** connection string (avoids the IPv6 problem `semi doctor` already detects).
- Build `semi init` and `semi import` as tested commands the skill calls, rather than having the agent improvise files.

## The flow (skill: `.claude/skills/semipress-setup/SKILL.md`)

The skill is resumable: every session starts with `semi doctor` and continues at the first stage not done.

1. **Tools.** Check Git and Node 22.9+. If missing, tell the writer exactly what to download (the agent cannot click through an installer).
2. **Get Semipress.** Clone `github.com/semipress/semipress`, install dependencies.
3. **Supabase.** Writer creates an account and a project from click-by-click instructions; copies the three values.
4. **Secrets.** Agent creates `cli/.env` and `web/.env.local` from the examples and opens them; the writer pastes values and saves. Doctor goes green without printing a value.
5. **Database.** `npm run semi -- migrate`.
6. **The publication.** Three questions, then `semi init` creates the content folder from a starter (`site.yml`, an About page) and starts a local Git history with no remote.
7. **First post: import.** The agent asks for the link to one of the writer's own posts (a free one), runs `semi import <url>`, and reports what converted and what was dropped. Fallback if the import fails or looks poor: a placeholder post from `semi init`, so setup never stalls here.
8. **Publish and look.** `semi publish --dry-run`, then publish, start the site and the Studio, open them. The writer can edit the imported post in the Studio but need not.
9. **Wrap-up.** `semi doctor --content-dir`, a plain summary, the next stages (deploy, import the rest from Substack, custom domain).

## Rules the skill gives the agent

- One step at a time, plain words, say what a command does before running it.
- Never ask for secrets in chat; never read `.env` files. The setting is a guard rail, not a lock; the skill states the rule too.
- Never write or rewrite the writer's words. Import converts formatting only.
- If the writer's screen differs from the instructions, ask what they see.
- Importing is for the writer's own writing; say so.

## `semi import <url>`

Layers:

1. **Generic.** Fetch the page; if it does not render without JavaScript, fall back to Playwright (already a dependency). Find the article body (reader-view style extraction). Take title, description, date and cover image from Open Graph and JSON-LD. Convert to Markdown. Download images next to the post.
2. **Adapters** for known platforms, chosen by hostname or page markers. Substack first: exact subtitle, slug, date, buttons, paywall markers, image CDN links. Each adapter is one small file.
3. **Report.** What converted, what was dropped (embeds, subscribe buttons, paywalled sections), and an extraction confidence. A poor result is reported, not published.

Failure cases the command must handle with a plain message: site blocks automated fetching, paid-only post, page not found, no article found.

Writes only under the content folder's `posts/<slug>/`, never overwrites an existing post without being told, never sends the writer's content anywhere.

**Dependency:** images inside posts must be stored with the post and uploaded on publish. This is the existing launch-checklist item "Images inside posts", now pulled forward.

## `semi init`

Creates the content folder from a starter: `site.yml` (name, description, byline from the three answers, neutral fallbacks elsewhere), an About page, a placeholder post (used only as the import fallback), and `git init`. Idempotent: refuses to touch a non-empty folder. Content folder `CLAUDE.md` is included so the writer's agent keeps the house rules.

## Files this adds or changes

- Add `.claude/skills/semipress-setup/SKILL.md`
- Add `.claude/settings.json` (deny reads of `.env` files)
- Add `cli/src/init/*`, `cli/src/import/*` (generic + `adapters/substack.ts`), tests
- Change `cli/src/publish.ts`/sync for post-local images
- Change `README.md` (paste-in prompt), `.claude/skills/semipress-cli/SKILL.md`, `documentation.md`, `docs/launch-checklist.md`, `roadmap.md`

## Build order (separate plans, each shippable)

1. `semi init` and the starter content folder.
2. Images inside posts (store and upload on publish).
3. `semi import` (generic layer + Substack adapter).
4. The skill, the settings file and the README prompt.
5. A real run on a clean Mac account, with Arpit; fixes; independent review.

## Testing

- Unit and integration tests for `init`, `import` (saved HTML fixtures: a Substack post, a generic blog post, a JS-rendered page, a paywalled post, a blocked fetch) and image handling. CI runs them without network.
- CLI end-to-end in CI: `init` → `import` (fixture) → `publish` against the throwaway Postgres.
- The skill itself cannot be unit-tested; it gets a recorded real run on a fresh Mac user account.

## Out of scope for the first version

Windows and Linux; deploying; domains; importing a whole archive (the migration skill, which reuses `semi import`); Google Doc import (later, as a second source); other platform adapters beyond Substack.

## Risks

- Platform page structures change: adapters fail with a clear message, the generic layer is the fallback.
- Some sites block automated fetching: say so and offer another post or the placeholder.
- Skill drift: the skill depends on exact command output; keep `semi doctor --json` the contract it reads.
