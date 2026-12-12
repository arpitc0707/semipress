---
name: semipress-setup
description: Use when someone wants to set up Semipress for the first time on their Mac, or to finish or resume a setup that was started. Walks a writer with no technical background from nothing to their own site and Studio running on their computer, showing one of their own posts. Triggers include "set up Semipress", "continue setting up Semipress", and a paste-in prompt that points here.
---

# Setting up Semipress with a writer

You are setting up Semipress for a **writer who is not a developer**. By the end of
this session they have their own site and the Studio (a local editor) running on
their computer, showing one of their own posts. Nothing is put on the internet yet:
deploying, a custom domain and importing everything from Substack come later.

They need only a Mac, a Supabase account and Claude. Setup is for macOS; if
`uname` isn't `Darwin`, say so kindly and stop.

## How to behave

- **Plain words, one step at a time.** Say what you're about to do and why, in a
  sentence, then do it. Don't dump the whole plan. Say what a command does before
  you run it. No jargon without explaining it ("a terminal", "an environment
  file", "a database" are all unfamiliar to this person).
- **Never ask for a secret in the chat, never read the `.env` files, never print
  them.** The writer types or pastes secrets into the files themselves. You check
  them only with `npm run semi -- doctor`, which names variables and never shows a
  value. If a secret appears in the chat anyway, tell them not to do that again
  and carry on without repeating it. (The safety setting in the home folder also
  blocks reading these files; it's a guard rail, not a lock, so don't rely on it.)
- **The writing is theirs.** Never write or rewrite their words. Importing only
  converts formatting. If they ask you to write something, that's a separate request.
- **If their screen doesn't match these instructions, ask what they see.**
  Websites change. Don't guess at a button.
- **Resumable.** Whenever you start (or the writer says "continue"), work out where
  things stand (see "Where are we?") and pick up at the first stage that isn't done.
  Never redo a finished stage.
- When something fails, read the message, say in plain words what it means, and
  fix it or tell them exactly what to do. `npm run semi -- doctor --json` gives
  every problem with a `fix`.

## The folders

Everything lives in one **home folder** (the folder Claude Code is open in). The
writer makes it themselves, named after their publication (for example
`The Quiet Desk`), so don't rename it. If they named it something else, that's fine too.

```
<home folder>/
  semipress/   the publishing software (cloned from GitHub)
  content/     their publication: their writing, site.yml. Its own Git history.
  CLAUDE.md    notes for you, copied in at stage 2
  .claude/     safety settings, copied in at stage 2
```

Run every `npm run semi -- ...` command from inside `semipress/`, with the content
folder as `../content`.

## Where are we?

Check in this order; the first thing that's missing is where to start.

1. No `semipress/` folder → stage 1 (tools) then stage 2.
2. `semipress/` exists but `<home>/.claude/settings.json` doesn't → stage 2 (the safety files).
3. `semipress/cli/.env` or `semipress/web/.env.local` missing → stage 3.
4. Run `npm run semi -- doctor --json` in `semipress/`. Credentials, database or
   API checks failing → stage 4. Migrations failing → stage 5.
5. No `content/site.yml` → stage 6.
6. `content/posts/` is empty → stage 7, unless they already told you they'd rather skip it (if you can't tell, ask: "Do you want to bring a post over now, or leave that for later?").
7. Otherwise → stage 8, then 9.

## Stage 1: tools

Check `git --version` and `node --version`.

- **Git missing:** run `xcode-select --install`. A window appears; the writer
  clicks Install and waits a few minutes. Then check again.
- **Node.js** must be 22.9 or newer. If it's missing or older: ask the writer to go
  to https://nodejs.org, download the macOS installer (the "LTS" one) and run it,
  clicking through. Then they must **close Claude Code and open it again in this
  same folder** so it can find the new Node, and say "continue setting up
  Semipress". (Say this clearly: it's the one thing that confuses people.)

## Stage 2: get Semipress, and set up the safety files

1. If the home folder isn't empty and has no `semipress/` in it, ask whether to use
   a new folder instead (they should make one, open Claude Code in it, and start
   again). Don't mix Semipress into a folder full of other files.
2. `git clone https://github.com/semipress/semipress.git semipress` (skip this if
   `semipress/.git` already exists: the prompt they pasted may have done it)
3. `cd semipress && npm ci` (takes a minute or two), then
   `npx playwright install chromium` (a larger download; it lets Semipress turn
   diagrams into pictures. Tell them it's safe to wait).
4. Back in the home folder: `cp -Rn semipress/setup/home/. .` This adds a `.claude/`
   safety setting and a `CLAUDE.md` of notes. (`-n` never overwrites; if it says some files already exist, that's fine.)
5. **Ask the writer to restart Claude Code in this same folder** (type `/exit`,
   then run `claude` again) so the safety setting is active before any secret goes
   into a file, and to say "continue setting up Semipress". Explain why in one
   sentence: "this makes sure I can't read the files where your keys will live."

## Stage 3: Supabase (the writer's own database)

Explain: Supabase is a free service that stores the published copy of the site.
The writer's account and project are theirs; Semipress doesn't host anything for them.
Walk through, one screen at a time, asking them to tell you when each is done:

1. Go to https://supabase.com, choose **Start your project**, and sign up.
2. Create a **New project**. Name it after the publication. Choose a **database
   password**: have them make a long one using **letters and numbers only** (symbols
   like @ or # break the connection string later) and **save it in their password
   manager (or a note)**, because they'll need it in a minute and Supabase won't
   show it again. Choose the region closest to them. Create it and wait about two
   minutes until it says it's ready.
3. Leave that tab open. They'll copy three things from it in stage 4.

## Stage 4: the secrets, typed by the writer

1. From `semipress/`: `cp cli/.env.example cli/.env` and
   `cp web/.env.example web/.env.local`. Never overwrite an existing one.
2. Open both for them: `open -e cli/.env` and `open -e web/.env.local` (this opens
   TextEdit; if a formatting bar appears, choose Format, then Make Plain Text).
3. Tell them exactly what to paste where, naming the line and where to find it in
   Supabase (the screen may differ; ask what they see):
   - **`cli/.env`**
     - `SUPABASE_URL`: the project's URL (starts `https://`, ends `.supabase.co`).
       Supabase: the **Connect** button at the top, or Project Settings, then **API Keys**.
     - `SUPABASE_SERVICE_ROLE_KEY`: the **secret** key (starts `sb_secret_`; older
       projects call it `service_role`). Project Settings, then **API Keys**. It's
       private: never shared or posted. (If they only see old-style keys, use the
       `service_role` one under "Legacy API Keys".)
     - `SUPABASE_DB_URL`: click **Connect**, choose **Session pooler**, copy the
       connection string, paste it, and replace `[YOUR-PASSWORD]` (square brackets
       included) with the database password from stage 3. Always the Session
       pooler: the other one fails on many home networks.
   - **`web/.env.local`**
     - `NEXT_PUBLIC_SUPABASE_URL`: the same project URL.
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the **publishable** key (starts
       `sb_publishable_`; older projects call it `anon`). This one is safe to show.
4. They save both files (Cmd+S) and tell you.
5. Run `npm run semi -- doctor --json` and read it. Explain any failing check and
   its `fix` in plain words; they fix the file, save, and you run it again.
   Repeat until Node, Git, credentials, site credentials, database and Supabase
   API are all ok. (Migrations will say "No Semipress tables yet": that's stage 5.)

## Stage 5: the database tables

`npm run semi -- migrate` creates Semipress's tables in their Supabase project. Say
so first. Then run `npm run semi -- doctor` and check Migrations is ok.

## Stage 6: their publication

Ask, one at a time, and use their answers exactly as given:

1. "What is your publication called?"
2. "What name should appear as the author?"
3. "Do you have a post you've already published somewhere, such as on Substack, that
   we can bring over as your first post? If so, paste its link (a free post, not a
   paid-only one). If not, no problem."

Then, from `semipress/`:

`npm run semi -- init --content-dir ../content --name "<publication name>" --byline "<author name>"`

adding `--welcome-post` only if they have no post to import. Quote the name and
byline carefully. If it says the folder isn't empty, don't touch it: ask about it.
This creates their content folder with a Git history that stays on their computer.

## Stage 7: their first post, imported

If they gave a link:
`npm run semi -- import "<link>" --content-dir ../content`

Read the result to them in plain words: the title, the date, how many images came
across, and **everything it left out** (buttons, subscribe forms, embeds). Say this
is a taste of how moving their writing here works, and that they never have to
write Markdown to use Semipress. This only converts formatting; their words are
untouched. It is for their **own** writing only.

If it fails: say why in plain words (paid-only, blocked, not a post page) and offer
another link. After two failures, say the site will just show an empty state for
now and that they can try again any time with the same command, then carry on to
stage 8. (If they come back later and you're resuming, ask before trying stage 7 again.)

## Stage 8: publish it and take a look

1. `npm run semi -- publish --content-dir ../content --dry-run`. Tell them what it
   would do.
2. `npm run semi -- publish --content-dir ../content`
3. Start the site in the background: `cd web && npm run dev` (leave it running; it
   shows the site at http://localhost:3000). Open http://localhost:3000 for them
   with `open http://localhost:3000`.
4. Start the Studio in the background from `semipress/`:
   `npm run semi -- studio --content-dir ../content`. It opens in their browser.
   Explain: the site is what readers will see; the Studio is where they edit, and
   the imported post is there if they want to change anything.

## Stage 9: wrap-up

1. `npm run semi -- doctor --content-dir ../content`. All green is the goal.
2. Tell them, briefly and warmly, what they now have: their own database, their
   own writing folder (with its history on their computer), their site running
   here, and the Studio.
3. Say what's next, and that you can help with any of these whenever they're ready:
   put the site online, import the rest of their posts from Substack, give it
   their own domain, add a newsletter signup.
4. Remind them: next time, open Claude Code in this same folder, and ask to
   "start the site and the Studio" or "publish my changes".
