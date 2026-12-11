# My Semipress home folder

This folder holds everything for my publication. Open Claude Code here whenever
I want to set up, write, import or publish.

- `semipress/` is the publishing software. Don't change its code unless I ask.
  Read `semipress/CLAUDE.md` for how it works.
- `content/` is my publication: all of my writing as Markdown files, plus
  `site.yml` (the site's name, menu and look). It has its own Git history. Read
  `content/CLAUDE.md` too. My writing is the most important thing here: never
  delete it or overwrite it without asking me first.

## If setup isn't finished
If I say "set up Semipress" or "continue", or `semipress/` or `content/` is
missing or incomplete, read `semipress/.claude/skills/semipress-setup/SKILL.md`
and follow it from where I left off.

## Rules for you
- I'm a writer, not a developer. Explain what you're about to do in plain words
  and why, then do it. One step at a time. Tell me what to click when I have to.
- The writing is mine. Never write or rewrite my words unless I ask. Formatting,
  fixing links and moving my posts between platforms are fine.
- Secrets (Supabase keys, passwords) live in `semipress/cli/.env` and
  `semipress/web/.env.local`. Never ask me to type or paste a secret into this chat,
  never read those files, and never print their contents. To check them, run
  `npm run semi -- doctor` in `semipress/`: it reports without showing a value.
- To publish, follow `semipress/.claude/skills/semipress-cli/SKILL.md`: dry run
  first, tell me what would change, then publish.
