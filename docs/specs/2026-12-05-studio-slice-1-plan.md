# Studio slice 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the local Studio (`semi studio`): a post list, a post editor (schema-driven frontmatter form, Markdown body, live preview), Suggest metadata via headless Claude Code, and a publish flow that dry-runs, publishes, commits and pushes, as specified in `docs/specs/2026-12-05-studio-slice-1-design.md`.

**Architecture:** The CLI's publish loop moves into an exported `publishContent()` that both `semi publish` and the Studio call. A new `studio/` Next.js workspace imports the CLI through a single entry, `@semipress/cli/lib`, and keeps all file, Git and Claude logic in plain Node modules under `studio/lib/` (unit-tested with `node:test`), with thin API routes and React client components on top. `semi studio` starts the Studio's dev server on `127.0.0.1` with a random token that a middleware turns into a SameSite=Strict cookie.

**Tech Stack:** Node.js ≥ 22.9, TypeScript, Next.js 15 (App Router, webpack dev server), React 19, Tailwind CSS v4 with `@tailwindcss/typography`, the `yaml` package (Document API), `node:test` + `tsx`, Playwright.

## Global Constraints

- Run everything from a feature branch, for example `studio-slice-1`. Before each commit, `git fetch` and rebase onto `origin/main` (the owner edits files on GitHub too).
- Node.js 22.9 or newer (`--env-file-if-exists` is used by the npm scripts).
- Next.js `^15.1.0`, React `^19.0.0`, Tailwind `^4.0.0`, matching `web/`. Run the Studio with plain `next dev` (webpack), never `--turbopack`.
- The Studio server binds to `127.0.0.1` only. Every request needs the token cookie; every non-GET request also needs an `Origin` equal to the Studio's own.
- Slice 1 writes only `posts/<folder>/post.md` files inside the content folder. The browser never sends file paths, only post folder names matching `^[a-z0-9-]+$`.
- Suggest metadata runs `claude -p --output-format json --json-schema <schema> --no-session-persistence --tools ""` with the author's own Claude plan. No Anthropic API key, no tools.
- Git: commit only in the content folder, only after a successful real publish, with `git commit -m "Publish: <slugs>" -- <files>`. Never push automatically, never force-push, never pull or merge.
- **Never run tests against a live publication's database.** Run the CLI and web suites without loading `cli/.env`/`web/.env.local` (DB-gated tests then skip), except where a step says to run one read-only dry-run test with env loaded. The Studio's e2e tests always use the fake publisher.
- Copy in UI, errors and docs: plain sentences; use Substack as the example platform; public docs assume the basics.
- Commits use conventional prefixes (`feat(cli):`, `feat(studio):`, `test(studio):`, `docs:`) and a DCO sign-off (`git commit -s`), per `CONTRIBUTING.md`.

## File structure

```
cli/
  package.json                      MODIFY  add "exports": {"./lib": "./src/lib.ts"}
  src/publish.ts                    CREATE  publishContent(), summarize(), result types
  src/lib.ts                        CREATE  the CLI's public API for other workspaces
  src/studio-command.ts             CREATE  `semi studio`: flags, prerequisite checks, starts next dev
  src/index.ts                      MODIFY  publish wraps publishContent(); adds `studio`
  src/schema.ts                     MODIFY  label + description for every post field
  src/sync/sync-post.ts             MODIFY  results carry sources (post.md + diagrams)
  test/publish.test.ts              CREATE
  test/schema.test.ts               MODIFY
  test/studio-command.test.ts       CREATE
package.json                        MODIFY  workspaces += "studio"
studio/
  package.json, next.config.ts, tsconfig.json, postcss.config.mjs      CREATE
  middleware.ts                     token cookie + Origin check
  app/globals.css, app/layout.tsx   site CSS and fonts
  app/page.tsx                      post list screen
  app/posts/[folder]/page.tsx       editor screen (server: schema + series)
  app/api/posts/route.ts            GET list, POST create
  app/api/posts/[folder]/route.ts   GET post or hash, PUT save
  app/api/preview/route.ts          POST body → HTML
  app/api/diagram/route.ts          GET diagram → PNG
  app/api/suggest/route.ts          GET availability, POST suggestions
  app/api/git/route.ts              GET status
  app/api/git/push/route.ts         POST push
  app/api/publish/route.ts          POST dry-run | publish
  lib/errors.ts                     StudioError (carries an HTTP status)
  lib/config.ts                     content folder from STUDIO_CONTENT_DIR
  lib/http.ts                       errors → JSON responses
  lib/auth.ts                       decideAccess() (pure)
  lib/slug.ts                       slugify() (pure, also used in the browser)
  lib/posts.ts                      list, read, create posts; folder validation; hashText()
  lib/series.ts                     listSeries()
  lib/frontmatter-edit.ts           splitPost(), rebuildPost()
  lib/save.ts                       writeAtomic(), savePost()
  lib/diff.ts                       diffFrontmatter() (pure, used in the browser)
  lib/preview.ts                    renderPreview()
  lib/diagrams.ts                   renderDiagramPreview() with cache
  lib/suggest.ts                    prompt, schema, runClaude(), parseClaudeOutput()
  lib/git.ts                        getStatus(), commitFiles(), push()
  lib/publish-flow.ts               createPublishFlow(): lock, fingerprint, commit
  lib/fake-publisher.ts             publisher used by e2e tests
  lib/client.ts                     browser fetch helper
  lib/ui.ts                         shared class names
  components/Header.tsx, PostList.tsx, NewPostDialog.tsx, GitStatus.tsx, PublishButton.tsx
  components/editor/PostEditor.tsx, DetailsForm.tsx, FieldControl.tsx, YamlBox.tsx, Preview.tsx, suggestions.tsx
  test/*.test.ts, test/fixtures/fake-claude.mjs
  playwright.config.ts, e2e/paths.mjs, e2e/reset-content.mjs, e2e/studio.spec.ts, e2e/fixtures/content/**
```

---

### Task 1: `publishContent()` with sources

**Files:**
- Create: `cli/src/publish.ts`
- Modify: `cli/src/sync/sync-post.ts` (return type at line 43; `return` statements at lines 85, 97, 198)
- Modify: `cli/src/index.ts` (imports lines 2-7, `ItemResult`/`summarize`/`runPublish`)
- Test: `cli/test/publish.test.ts`

**Interfaces:**
- Produces:
  - `type PublishKind = "series" | "site" | "post" | "page"`
  - `type PublishItem = { slug: string; action: SyncAction; sources: string[] }` (sources are relative to the content folder)
  - `type PublishSummary = { synced: number; unchanged: number; wouldSync: number }`
  - `type PublishResult = { series: PublishItem[]; site: PublishItem[]; posts: PublishItem[]; pages: PublishItem[]; summary: PublishSummary }`
  - `summarize(items: PublishItem[]): PublishSummary`
  - `publishContent(contentDir: string, opts: { dryRun: boolean; onItem?: (kind: PublishKind, item: PublishItem) => void }): Promise<PublishResult>`
  - `syncPost(...)` now resolves `{ action, slug, sources }`.

- [ ] **Step 1: Write the failing tests**

Create `cli/test/publish.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { publishContent, summarize, type PublishItem } from "../src/publish.ts";
import { closeSql } from "../src/db.ts";

const RUN_DB_TESTS = Boolean(process.env.SUPABASE_DB_URL);

test("summarize counts each action", () => {
  const items: PublishItem[] = [
    { slug: "a", action: "synced", sources: [] },
    { slug: "b", action: "unchanged", sources: [] },
    { slug: "c", action: "would-sync", sources: [] },
    { slug: "d", action: "would-sync", sources: [] },
  ];
  assert.deepEqual(summarize(items), { synced: 1, unchanged: 1, wouldSync: 2 });
});

async function makeContentDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-publish-"));
  const slug = `studio-test-${Date.now()}`;
  await fs.mkdir(path.join(dir, "posts", slug), { recursive: true });
  await fs.mkdir(path.join(dir, "diagrams", "demo"), { recursive: true });
  await fs.writeFile(
    path.join(dir, "site.yml"),
    "site_title: Test\nhero:\n  headline: H\n  subheadline: S\nnav:\n  - label: About\n    href: /about\nbio: Bio.\n",
  );
  await fs.writeFile(
    path.join(dir, "posts", slug, "post.md"),
    `---\ntitle: Test\nslug: ${slug}\nstatus: draft\n---\n\n::diagram{src="diagrams/demo/box.svg" alt="Box" caption="Box"}\n`,
  );
  await fs.writeFile(
    path.join(dir, "diagrams", "demo", "box.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><rect width="100" height="50" fill="#2f6e57"/></svg>',
  );
  return dir;
}

// Dry run only: reads the database to compare, writes nothing.
test("dry run reports each item with its source files", { skip: !RUN_DB_TESTS }, async () => {
  const dir = await makeContentDir();
  const seen: string[] = [];
  try {
    const result = await publishContent(dir, { dryRun: true, onItem: (kind, item) => seen.push(`${kind}:${item.slug}`) });
    const post = result.posts[0];
    assert.equal(post.action, "would-sync");
    assert.deepEqual(post.sources, [path.join("posts", post.slug, "post.md"), "diagrams/demo/box.svg"]);
    assert.deepEqual(result.site[0].sources, ["site.yml"]);
    assert.equal(result.summary.wouldSync, result.site.length + result.posts.length);
    assert.deepEqual(seen, [`site:site`, `post:${post.slug}`]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
    await closeSql();
  }
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd cli && node --env-file-if-exists=.env --import tsx --test test/publish.test.ts`
Expected: FAIL, `Cannot find module '../src/publish.ts'`.

- [ ] **Step 3: Make `syncPost` return its sources**

In `cli/src/sync/sync-post.ts`, change the return type on line 43 from `Promise<{ action: SyncAction; slug: string }>` to:

```ts
): Promise<{ action: SyncAction; slug: string; sources: string[] }> {
```

Directly after `const diagramSrcs = collectDiagramSrcs(tree);` add:

```ts
  // Every content-folder file that feeds this post, relative to the content
  // folder: the post itself plus each diagram it references. The Studio
  // commits exactly these files after a publish.
  const sources = [path.relative(contentDir, filePath), ...diagramSrcs];
```

Change the three returns to:

```ts
    return { action: "unchanged", slug, sources };
```
```ts
    return { action: "would-sync", slug, sources };
```
```ts
  return { action: "synced", slug, sources };
```

- [ ] **Step 4: Create `cli/src/publish.ts`**

```ts
// cli/src/publish.ts
// The one publish path. `semi publish` and the Studio both call
// publishContent, so they can never behave differently.
import fs from "node:fs/promises";
import path from "node:path";
import { walkContent } from "./walk-content.js";
import { syncPost } from "./sync/sync-post.js";
import { syncPage } from "./sync/sync-page.js";
import { syncSeries } from "./sync/sync-series.js";
import { syncSite, getWatermark, parseSiteYml } from "./sync/sync-site.js";
import type { SyncAction } from "./sync/shared.js";

export type PublishKind = "series" | "site" | "post" | "page";
export type PublishItem = { slug: string; action: SyncAction; sources: string[] };
export type PublishSummary = { synced: number; unchanged: number; wouldSync: number };
export type PublishResult = {
  series: PublishItem[];
  site: PublishItem[];
  posts: PublishItem[];
  pages: PublishItem[];
  summary: PublishSummary;
};

export function summarize(items: PublishItem[]): PublishSummary {
  return {
    synced: items.filter((i) => i.action === "synced").length,
    unchanged: items.filter((i) => i.action === "unchanged").length,
    wouldSync: items.filter((i) => i.action === "would-sync").length,
  };
}

async function siteSources(siteYml: string, contentDir: string): Promise<string[]> {
  const data = parseSiteYml(await fs.readFile(siteYml, "utf8"), siteYml);
  const images = Object.values(data.images ?? {}).filter((p): p is string => typeof p === "string");
  return [path.relative(contentDir, siteYml), ...images];
}

// Order matters: series first (posts reference them), then site.yml (its
// watermark feeds every diagram), then posts, then pages.
export async function publishContent(
  contentDir: string,
  opts: { dryRun: boolean; onItem?: (kind: PublishKind, item: PublishItem) => void },
): Promise<PublishResult> {
  const { dryRun, onItem } = opts;
  const rel = (file: string) => path.relative(contentDir, file);
  const { posts, pages, series, siteYml } = await walkContent(contentDir);
  const result: PublishResult = { series: [], site: [], posts: [], pages: [], summary: { synced: 0, unchanged: 0, wouldSync: 0 } };
  const report = (kind: PublishKind, list: PublishItem[], item: PublishItem) => {
    list.push(item);
    onItem?.(kind, item);
  };

  for (const file of series) {
    const r = await syncSeries(file, { dryRun });
    report("series", result.series, { slug: String(r.slug), action: r.action, sources: [rel(file)] });
  }
  if (siteYml) {
    const r = await syncSite(siteYml, { dryRun });
    report("site", result.site, { slug: r.slug, action: r.action, sources: await siteSources(siteYml, contentDir) });
  }
  const watermark = siteYml ? await getWatermark(siteYml) : null;
  for (const file of posts) {
    const r = await syncPost(file, contentDir, { dryRun, watermark });
    report("post", result.posts, r);
  }
  for (const file of pages) {
    const r = await syncPage(file, { dryRun });
    report("page", result.pages, { slug: r.slug, action: r.action, sources: [rel(file)] });
  }

  result.summary = summarize([...result.series, ...result.site, ...result.posts, ...result.pages]);
  return result;
}
```

- [ ] **Step 5: Make `semi publish` a wrapper**

In `cli/src/index.ts`, replace the import lines 2-7 (`walkContent`, `syncPost`, `SyncAction`, `syncPage`, `syncSeries`, `syncSite`) with:

```ts
import { publishContent } from "./publish.js";
import type { SyncAction } from "./sync/shared.js";
```

Delete `type ItemResult = ...` and the whole `function summarize(...)`. Replace the body of `runPublish` from `const { posts, pages, series, siteYml } = await walkContent(contentDir);` to the end of the function with:

```ts
  const result = await publishContent(contentDir, {
    dryRun,
    onItem: json ? undefined : (kind, item) => console.log(`${kind}: ${item.slug} (${describeAction(item.action, dryRun)})`),
  });

  if (json) {
    console.log(JSON.stringify({ ok: true, command: "publish", dryRun, ...result }));
    return;
  }

  const total = result.summary;
  console.log(
    dryRun
      ? `\nDry run: ${total.wouldSync} item(s) would sync, ${total.unchanged} unchanged. Nothing was written.`
      : `\nDone. ${total.synced} item(s) synced, ${total.unchanged} unchanged.`,
  );
}
```

- [ ] **Step 6: Run the new tests, then the whole CLI suite without DB env**

Run: `cd cli && node --env-file-if-exists=.env --import tsx --test test/publish.test.ts`
Expected: PASS (2 tests; the dry-run test is read-only).

Run: `cd cli && npm test`
Expected: PASS; DB-gated tests are skipped because `.env` isn't loaded.

Run: `cd cli && npx tsc --noEmit -p .`
Expected: no output.

- [ ] **Step 7: Check the CLI output is unchanged apart from `sources`**

Run: `npm run --silent semi -- publish --content-dir <a content folder> --dry-run --json`
Expected: the same keys as before (`ok`, `command`, `dryRun`, `series`, `site`, `posts`, `pages`, `summary`), with a `sources` array on every item.

- [ ] **Step 8: Commit**

```bash
git add cli/src/publish.ts cli/src/sync/sync-post.ts cli/src/index.ts cli/test/publish.test.ts
git commit -s -m "feat(cli): extract publishContent and report each item's source files"
```

---

### Task 2: Labels and descriptions for post fields

**Files:**
- Modify: `cli/src/schema.ts` (the `FrontmatterField` interface, the `post.frontmatter` array, `formatSchemaHuman`)
- Test: `cli/test/schema.test.ts`

**Interfaces:**
- Produces: `FrontmatterField` gains `label?: string; description?: string`. Every entry in `getSchema().post.frontmatter` has both.

- [ ] **Step 1: Write the failing tests**

Append to `cli/test/schema.test.ts`:

```ts
test("every post field has a label and a description", () => {
  for (const field of getSchema().post.frontmatter) {
    assert.ok(field.label, `${field.name} has no label`);
    assert.ok(field.description, `${field.name} has no description`);
  }
});

test("answers is explained as questions the post answers", () => {
  const answers = getSchema().post.frontmatter.find((f) => f.name === "answers");
  assert.equal(answers?.label, "Questions it answers");
  assert.match(formatSchemaHuman(getSchema()), /Questions this post answers, in readers' own words/);
});
```

If the file doesn't already import them, add `import { getSchema, formatSchemaHuman } from "../src/schema.ts";`.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd cli && node --import tsx --test test/schema.test.ts`
Expected: FAIL, `slug has no label`.

- [ ] **Step 3: Implement**

In `cli/src/schema.ts`, extend the interface:

```ts
export interface FrontmatterField {
  name: string;
  required: boolean;
  type: string;
  notes?: string;
  label?: string; // human-readable name for forms (the Studio)
  description?: string; // one-line explanation shown under the field and by `semi schema`
}
```

Replace the `post.frontmatter` array with:

```ts
      frontmatter: [
        { name: "slug", required: true, type: "string", notes: "lowercase letters, digits, hyphens; must not be a reserved slug", label: "URL slug", description: "The post's address, /p/<slug>. Keep a post's Substack slug so old links still work." },
        { name: "title", required: true, type: "string", label: "Title", description: "The post's headline." },
        { name: "subtitle", required: false, type: "string", label: "Subtitle", description: "One line shown under the title." },
        { name: "description", required: false, type: "string", label: "Search description", description: "Shown in search results and link previews. Under 160 characters." },
        { name: "summary", required: false, type: "string", label: "Summary", description: "The answer-first paragraph: two or three sentences that sum up the post." },
        { name: "answers", required: false, type: "string[]", label: "Questions it answers", description: "Questions this post answers, in readers' own words." },
        { name: "faq", required: false, type: "array", label: "FAQ", description: "Optional short question-and-answer pairs, each with q and a." },
        { name: "level", required: false, type: "beginner | intermediate | advanced", label: "Level", description: "Who the post is written for." },
        { name: "series", required: false, type: "string", notes: "must match an existing series slug", label: "Series", description: "The series this post belongs to." },
        { name: "series_order", required: false, type: "number", notes: "required together with series, omitted together with it", label: "Part number", description: "This post's position in its series." },
        { name: "status", required: false, type: "draft | scheduled | published", notes: "defaults to draft", label: "Status", description: "Only published posts appear on the site." },
        { name: "publish_at", required: false, type: "date", label: "Publish date", description: "The date and time the post is published." },
        { name: "comments", required: false, type: "boolean", notes: "defaults to true; set to false to disable", label: "Comments", description: "Allow reader comments on this post." },
        { name: "email", required: false, type: "boolean", notes: "defaults to false", label: "Email", description: "Marks the post as one to send as a newsletter. Not used by the site yet." },
        { name: "author", required: false, type: "string", notes: "parsed but not persisted yet — single-author v1 has no author column", label: "Author", description: "Byline for a guest post. Not saved to the site yet; the site-wide author is shown." },
        { name: "topics", required: false, type: "string[]", notes: "parsed but not persisted yet — no topic table in this phase", label: "Topics", description: "Topic tags. Not saved to the site yet." },
      ],
```

In `formatSchemaHuman`, replace the post-field loop with:

```ts
  for (const field of schema.post.frontmatter) {
    lines.push(`  ${field.name}${field.required ? " (required)" : ""}: ${field.type}${field.notes ? ` — ${field.notes}` : ""}`);
    if (field.description) lines.push(`      ${field.description}`);
  }
```

- [ ] **Step 4: Run the tests**

Run: `cd cli && node --import tsx --test test/schema.test.ts && npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add cli/src/schema.ts cli/test/schema.test.ts
git commit -s -m "feat(cli): add a label and description to every post field"
```

---

### Task 3: CLI library entry and the `studio/` workspace

**Files:**
- Create: `cli/src/lib.ts`
- Modify: `cli/package.json` (add `exports`)
- Modify: `package.json` (root workspaces)
- Create: `studio/package.json`, `studio/next.config.ts`, `studio/tsconfig.json`, `studio/postcss.config.mjs`, `studio/next-env.d.ts`, `studio/app/globals.css`, `studio/app/layout.tsx`, `studio/app/page.tsx`
- Test: `studio/test/cli-lib.test.ts`

**Interfaces:**
- Produces: `@semipress/cli/lib` exporting `getSchema`, `ContentSchema`, `FrontmatterField`, `walkContent`, `parseFrontmatter`, `parseBody`, `renderHtml`, `renderDiagramToPng`, `getWatermark`, `parseSiteYml`, `RESERVED_SLUGS`, `assertValidSlug`, `SyncAction`, `publishContent`, `summarize`, `PublishItem`, `PublishKind`, `PublishResult`, `PublishSummary`, `classifyError`, `ErrorType`.

- [ ] **Step 1: Write the failing test**

Create `studio/test/cli-lib.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { getSchema, publishContent, RESERVED_SLUGS } from "@semipress/cli/lib";

test("the Studio can import the CLI's public API", () => {
  assert.ok(getSchema().post.frontmatter.some((f) => f.name === "title"));
  assert.equal(typeof publishContent, "function");
  assert.ok(RESERVED_SLUGS.has("p"));
});
```

- [ ] **Step 2: Create `cli/src/lib.ts`**

```ts
// cli/src/lib.ts
// The CLI's public API for other workspaces (the Studio). Import from
// "@semipress/cli/lib", never from deep paths.
export { getSchema, type ContentSchema, type FrontmatterField } from "./schema.js";
export { walkContent } from "./walk-content.js";
export { parseFrontmatter } from "./content/frontmatter.js";
export { parseBody } from "./content/parse-markdown.js";
export { renderHtml } from "./content/render-html.js";
export { renderDiagramToPng } from "./diagrams/render-diagram.js";
export { getWatermark, parseSiteYml } from "./sync/sync-site.js";
export { RESERVED_SLUGS, assertValidSlug, type SyncAction } from "./sync/shared.js";
export { publishContent, summarize, type PublishItem, type PublishKind, type PublishResult, type PublishSummary } from "./publish.js";
export { classifyError, type ErrorType } from "./errors.js";
```

In `cli/package.json`, add after `"bin"`:

```json
  "exports": {
    "./lib": "./src/lib.ts"
  },
```

In the root `package.json`, change `"workspaces"` to `["cli", "web", "studio"]`.

- [ ] **Step 3: Create the Studio workspace files**

`studio/package.json`:

```json
{
  "name": "@semipress/studio",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "next dev -H 127.0.0.1 -p 4000",
    "test": "node --import tsx --test test/**/*.test.ts",
    "test:e2e": "playwright test"
  },
  "dependencies": {
    "@semipress/cli": "*",
    "next": "^15.1.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "yaml": "^2.6.0"
  },
  "devDependencies": {
    "@playwright/test": "^1.48.0",
    "@tailwindcss/postcss": "^4.0.0",
    "@tailwindcss/typography": "^0.5.15",
    "@types/node": "^22.7.5",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "tailwindcss": "^4.0.0",
    "tsx": "^4.19.1",
    "typescript": "^5.6.3"
  }
}
```

`studio/next.config.ts`:

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The CLI ships TypeScript source; compile it as part of the Studio.
  transpilePackages: ["@semipress/cli"],
  // Native or heavy server-only packages the CLI uses: load them with Node, don't bundle.
  serverExternalPackages: ["playwright", "playwright-core", "sharp", "postgres"],
  webpack(config) {
    // The CLI's source uses NodeNext-style "./x.js" imports that point at .ts files.
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
};

export default nextConfig;
```

`studio/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", "**/*.mjs", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

`studio/postcss.config.mjs`:

```js
export default {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};
```

`studio/next-env.d.ts`:

```ts
/// <reference types="next" />
/// <reference types="next/image-types/global" />
```

`studio/app/globals.css` (the preview must look like the site, so reuse its stylesheet):

```css
@import "../../web/app/globals.css";
```

`studio/app/layout.tsx`:

```tsx
import type { Metadata } from "next";
import { Source_Serif_4, Inter } from "next/font/google";
import "./globals.css";

// Same fonts and CSS variables as web/app/layout.tsx, so the preview matches the site.
const sourceSerif = Source_Serif_4({ subsets: ["latin"], variable: "--font-source-serif", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = { title: "Semipress Studio" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sourceSerif.variable} ${inter.variable}`}>
      <body>{children}</body>
    </html>
  );
}
```

`studio/app/page.tsx` (temporary; Task 8 replaces it):

```tsx
import { getSchema } from "@semipress/cli/lib";

export default function Home() {
  return <main className="p-6 font-serif">Semipress Studio: {getSchema().post.frontmatter.length} post fields</main>;
}
```

Add to the root `.gitignore`: `studio/.next/` (if `.next/` isn't already ignored everywhere), and `studio/test-results/`, `studio/playwright-report/`.

- [ ] **Step 4: Install and run the test**

Run: `npm install` (from the repo root)
Run: `npm test --workspace studio`
Expected: PASS (1 test).

- [ ] **Step 5: Verify Next.js compiles the CLI**

Run: `npm run dev --workspace studio` in one terminal, then in another: `curl -s http://127.0.0.1:4000/ | grep -o "Semipress Studio: [0-9]* post fields"`
Expected: `Semipress Studio: 16 post fields`. If compilation fails on a `.js` import or a native package, fix `next.config.ts` before going on (this is the riskiest integration point). Stop the dev server.

- [ ] **Step 6: Typecheck and commit**

Run: `npx tsc --noEmit -p studio && npx tsc --noEmit -p cli`
Expected: no output.

```bash
git add cli/src/lib.ts cli/package.json package.json package-lock.json .gitignore studio
git commit -s -m "feat(studio): add the Studio workspace and the CLI's library entry"
```

---

### Task 4: Token access and the `semi studio` command

**Files:**
- Create: `studio/lib/auth.ts`, `studio/middleware.ts`, `cli/src/studio-command.ts`
- Modify: `cli/src/index.ts` (help text, command dispatch)
- Test: `studio/test/auth.test.ts`, `cli/test/studio-command.test.ts`, `cli/test/cli.test.ts`

**Interfaces:**
- Produces:
  - `TOKEN_COOKIE = "semipress_studio"`
  - `decideAccess(req: { method: string; url: string; origin: string | null; cookieToken: string | undefined }, expectedToken: string | undefined): { kind: "allow" } | { kind: "set-cookie"; redirectTo: string } | { kind: "deny"; reason: string }`
  - `parseStudioFlags(args: string[]): { contentDir?: string; port: number; open: boolean; help: boolean }`
  - `checkStudioPrereqs(contentDir: string, env?: NodeJS.ProcessEnv): Promise<string>` (absolute content folder)
  - `portIsFree(port: number): Promise<boolean>`
  - `runStudio(args: string[]): Promise<void>`
  - Environment passed to the Studio: `STUDIO_CONTENT_DIR`, `STUDIO_TOKEN`.

- [ ] **Step 1: Write the failing tests**

`studio/test/auth.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { decideAccess } from "../lib/auth.ts";

const BASE = "http://127.0.0.1:4000";
const req = (over: Partial<Parameters<typeof decideAccess>[0]> = {}) => ({
  method: "GET",
  url: `${BASE}/`,
  origin: null,
  cookieToken: undefined,
  ...over,
});

test("denies everything when the Studio has no token", () => {
  assert.equal(decideAccess(req({ cookieToken: "x" }), undefined).kind, "deny");
});

test("a correct ?token sets the cookie and redirects to the clean URL", () => {
  const d = decideAccess(req({ url: `${BASE}/posts/a?token=secret` }), "secret");
  assert.deepEqual(d, { kind: "set-cookie", redirectTo: `${BASE}/posts/a` });
});

test("a wrong ?token is denied", () => {
  assert.equal(decideAccess(req({ url: `${BASE}/?token=nope` }), "secret").kind, "deny");
});

test("requests without the cookie are denied", () => {
  assert.equal(decideAccess(req(), "secret").kind, "deny");
});

test("GET with the cookie is allowed", () => {
  assert.equal(decideAccess(req({ cookieToken: "secret" }), "secret").kind, "allow");
});

test("a write from another origin is denied even with the cookie", () => {
  const d = decideAccess(req({ method: "POST", cookieToken: "secret", origin: "https://evil.example" }), "secret");
  assert.equal(d.kind, "deny");
});

test("a write from the Studio's own origin is allowed", () => {
  const d = decideAccess(req({ method: "PUT", cookieToken: "secret", origin: BASE }), "secret");
  assert.equal(d.kind, "allow");
});
```

`cli/test/studio-command.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { parseStudioFlags, checkStudioPrereqs, portIsFree } from "../src/studio-command.ts";
import { ConfigError, UsageError, ValidationError } from "../src/errors.ts";

const FULL_ENV = { SUPABASE_URL: "u", SUPABASE_SERVICE_ROLE_KEY: "k", SUPABASE_DB_URL: "d" };

test("parses flags with defaults", () => {
  assert.deepEqual(parseStudioFlags(["--content-dir", "~/x"]), { contentDir: "~/x", port: 4000, open: true, help: false });
  assert.deepEqual(parseStudioFlags(["--content-dir", "x", "--port", "4100", "--no-open"]), { contentDir: "x", port: 4100, open: false, help: false });
});

test("rejects a bad port", () => {
  assert.throws(() => parseStudioFlags(["--port", "abc"]), UsageError);
  assert.throws(() => parseStudioFlags(["--port", "70000"]), UsageError);
});

test("checks the content folder and credentials", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "semi-studio-"));
  await assert.rejects(checkStudioPrereqs(path.join(dir, "missing"), FULL_ENV), ValidationError);
  await assert.rejects(checkStudioPrereqs(dir, FULL_ENV), /No site\.yml/);
  await fs.writeFile(path.join(dir, "site.yml"), "site_title: T\n");
  await assert.rejects(checkStudioPrereqs(dir, { SUPABASE_URL: "u" }), (err: Error) => {
    assert.ok(err instanceof ConfigError);
    assert.match(err.message, /SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL/);
    return true;
  });
  assert.equal(await checkStudioPrereqs(dir, FULL_ENV), path.resolve(dir));
  await fs.rm(dir, { recursive: true, force: true });
});

test("detects a port in use", async () => {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as net.AddressInfo;
  assert.equal(await portIsFree(port), false);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  assert.equal(await portIsFree(port), true);
});
```

Add to `cli/test/cli.test.ts`, after the existing help tests:

```ts
test("top-level help lists the studio command", async () => {
  const { stdout } = await runCli(["--help"]);
  assert.match(stdout, /studio/);
});

test("studio --help exits 0 and shows an example", async () => {
  const { stdout, exitCode } = await runCli(["studio", "--help"]);
  assert.equal(exitCode, 0);
  assert.match(stdout, /semi studio --content-dir/);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --workspace studio` and `cd cli && node --import tsx --test test/studio-command.test.ts test/cli.test.ts`
Expected: FAIL (missing modules; help has no `studio`).

- [ ] **Step 3: Implement `studio/lib/auth.ts`**

```ts
// studio/lib/auth.ts
// The Studio can write files and publish, so only its own page may drive it.
// `semi studio` opens the browser with ?token=…; that becomes a
// SameSite=Strict, HttpOnly cookie. Writes must also come from the Studio's
// own origin, which stops other websites from calling localhost.
export const TOKEN_COOKIE = "semipress_studio";

export type AccessDecision =
  | { kind: "allow" }
  | { kind: "set-cookie"; redirectTo: string }
  | { kind: "deny"; reason: string };

const deny = (reason: string): AccessDecision => ({ kind: "deny", reason });

export function decideAccess(
  req: { method: string; url: string; origin: string | null; cookieToken: string | undefined },
  expectedToken: string | undefined,
): AccessDecision {
  if (!expectedToken) return deny("The Studio has no access token. Start it with `semi studio`.");
  const url = new URL(req.url);
  const queryToken = url.searchParams.get("token");
  if (queryToken !== null) {
    if (queryToken !== expectedToken) return deny("This Studio link is invalid. Use the link `semi studio` printed.");
    url.searchParams.delete("token");
    return { kind: "set-cookie", redirectTo: url.toString() };
  }
  if (req.cookieToken !== expectedToken) return deny("Open the Studio from the link `semi studio` printed.");
  const isWrite = req.method !== "GET" && req.method !== "HEAD";
  if (isWrite && req.origin !== url.origin) return deny("A request from another website was blocked.");
  return { kind: "allow" };
}
```

`studio/middleware.ts`:

```ts
import { NextResponse, type NextRequest } from "next/server";
import { decideAccess, TOKEN_COOKIE } from "./lib/auth";

export function middleware(request: NextRequest) {
  const token = process.env.STUDIO_TOKEN;
  const decision = decideAccess(
    {
      method: request.method,
      url: request.url,
      origin: request.headers.get("origin"),
      cookieToken: request.cookies.get(TOKEN_COOKIE)?.value,
    },
    token,
  );
  if (decision.kind === "allow") return NextResponse.next();
  if (decision.kind === "set-cookie") {
    const response = NextResponse.redirect(decision.redirectTo);
    response.cookies.set(TOKEN_COOKIE, token!, { httpOnly: true, sameSite: "strict", path: "/" });
    return response;
  }
  return new NextResponse(decision.reason, { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
}

export const config = { matcher: ["/((?!_next/).*)"] };
```

- [ ] **Step 4: Implement `cli/src/studio-command.ts`**

```ts
// cli/src/studio-command.ts
// `semi studio`: checks the content folder and credentials, then starts the
// Studio's Next.js dev server on 127.0.0.1 with a fresh access token.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigError, UsageError, ValidationError } from "./errors.js";

export const STUDIO_HELP = `semi studio — open the local Studio to edit and publish posts

Usage:
  semi studio --content-dir <path> [--port <number>] [--no-open]

Options:
  --content-dir <path>   Required. Path to your content folder (the one holding site.yml and posts/).
  --port <number>        Port on 127.0.0.1 (default 4000).
  --no-open              Don't open the browser; just print the link.
  --help, -h             Show this help.

Example:
  semi studio --content-dir ~/my-publication`;

// Publishing needs all three; checked up front so the Studio never fails at the Publish button.
const PUBLISH_ENV = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_DB_URL"];

export function parseStudioFlags(args: string[]) {
  const value = (flag: string) => {
    const i = args.indexOf(flag);
    return i === -1 ? undefined : args[i + 1];
  };
  const portRaw = value("--port");
  const port = portRaw === undefined ? 4000 : Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new UsageError(`Invalid --port "${portRaw}": use a whole number from 1 to 65535`);
  }
  return {
    contentDir: value("--content-dir"),
    port,
    open: !args.includes("--no-open"),
    help: args.includes("--help") || args.includes("-h"),
  };
}

export async function checkStudioPrereqs(contentDir: string, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const abs = path.resolve(contentDir);
  const stat = await fs.stat(abs).catch(() => null);
  if (!stat?.isDirectory()) throw new ValidationError(`Content folder not found: ${abs}`);
  if (!(await fs.stat(path.join(abs, "site.yml")).catch(() => null))) {
    throw new ValidationError(`No site.yml in ${abs}. Is this your content folder?`);
  }
  const missing = PUBLISH_ENV.filter((name) => !env[name]);
  if (missing.length) {
    throw new ConfigError(
      `Missing required environment variable${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Add them to cli/.env (see cli/.env.example).`,
    );
  }
  return abs;
}

export function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
}

async function waitForServer(url: string, timeoutMs = 120_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetch(url, { redirect: "manual" });
      return; // any HTTP answer (even 403) means the server is up
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error(`The Studio didn't start within ${timeoutMs / 1000} seconds`);
}

function openBrowser(url: string): void {
  const [cmd, args] =
    process.platform === "darwin" ? ["open", [url]]
    : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]]
    : ["xdg-open", [url]];
  spawn(cmd, args as string[], { stdio: "ignore", detached: true }).unref();
}

export async function runStudio(args: string[]): Promise<void> {
  const flags = parseStudioFlags(args);
  if (flags.help) {
    console.log(STUDIO_HELP);
    return;
  }
  if (!flags.contentDir) throw new UsageError("Missing required flag: --content-dir <path>");
  const contentDir = await checkStudioPrereqs(flags.contentDir);
  if (!(await portIsFree(flags.port))) {
    throw new UsageError(`Port ${flags.port} is already in use. Stop whatever is using it, or pass --port <number>.`);
  }

  const studioDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../studio");
  const nextBin = createRequire(path.join(studioDir, "package.json")).resolve("next/dist/bin/next");
  const token = randomBytes(24).toString("hex");
  const child = spawn(process.execPath, [nextBin, "dev", "-H", "127.0.0.1", "-p", String(flags.port)], {
    cwd: studioDir,
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, STUDIO_CONTENT_DIR: contentDir, STUDIO_TOKEN: token },
  });
  process.on("SIGINT", () => child.kill("SIGINT"));
  process.on("SIGTERM", () => child.kill("SIGTERM"));

  await waitForServer(`http://127.0.0.1:${flags.port}/`);
  const url = `http://127.0.0.1:${flags.port}/?token=${token}`;
  console.log(`\nSemipress Studio is running for ${contentDir}\nOpen: ${url}\nPress Ctrl+C to stop.\n`);
  if (flags.open) openBrowser(url);
  await new Promise<void>((resolve) => child.on("exit", () => resolve()));
}
```

- [ ] **Step 5: Wire it into `cli/src/index.ts`**

Add the import: `import { runStudio } from "./studio-command.js";`

In `TOP_LEVEL_HELP`, add a line under `schema`:

```
  studio    Open the local Studio to edit and publish posts
```

In `main()`, before the `Unknown command` throw:

```ts
  if (command === "studio") {
    await runStudio(rest);
    return;
  }
```

- [ ] **Step 6: Run the tests**

Run: `npm test --workspace studio`
Run: `cd cli && node --import tsx --test test/studio-command.test.ts test/cli.test.ts`
Expected: PASS.

- [ ] **Step 7: Check the command by hand**

Create a throwaway content folder with the `site.yml` from the README's Getting started section, then run:
`npm run semi -- studio --content-dir <that folder> --no-open`
Expected: it prints `Open: http://127.0.0.1:4000/?token=…`. Then:
- `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:4000/` → `403`
- `curl -s -o /dev/null -w "%{http_code}" "<the printed link>"` → `307`
Stop it with Ctrl+C.

- [ ] **Step 8: Commit**

```bash
git add studio/lib/auth.ts studio/middleware.ts studio/test/auth.test.ts cli/src/studio-command.ts cli/src/index.ts cli/test/studio-command.test.ts cli/test/cli.test.ts
git commit -s -m "feat(cli): add semi studio with token-protected local access"
```

---

### Task 5: Listing, reading and creating posts

**Files:**
- Create: `studio/lib/errors.ts`, `studio/lib/config.ts`, `studio/lib/http.ts`, `studio/lib/slug.ts`, `studio/lib/posts.ts`, `studio/lib/series.ts`
- Create: `studio/app/api/posts/route.ts`
- Test: `studio/test/posts.test.ts`

**Interfaces:**
- Produces:
  - `class StudioError extends Error { status: number }` — `new StudioError(message, status = 400)`
  - `getContentDir(): string`
  - `toErrorResponse(err: unknown): NextResponse` — JSON `{ error: { type, message } }`
  - `slugify(title: string): string`
  - `FOLDER_RE = /^[a-z0-9-]+$/`, `assertFolderName(folder: string): void`, `postPath(contentDir: string, folder: string): string`, `hashText(raw: string): string`
  - `type PostSummary = { folder: string; title: string; slug: string; status: string; series: string | null; updatedAt: string; error?: string }`
  - `listPosts(contentDir: string): Promise<PostSummary[]>` (newest edit first)
  - `readPost(contentDir: string, folder: string): Promise<{ raw: string; hash: string }>`
  - `createPost(contentDir: string, input: { title: string; slug: string }): Promise<{ folder: string }>`
  - `type SeriesOption = { slug: string; title: string }`, `listSeries(contentDir: string): Promise<SeriesOption[]>`
  - `GET /api/posts` → `{ posts: PostSummary[] }`; `POST /api/posts` `{ title, slug }` → `201 { folder }`

- [ ] **Step 1: Write the failing tests**

`studio/test/posts.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assertFolderName, createPost, listPosts, postPath, readPost } from "../lib/posts.ts";
import { listSeries } from "../lib/series.ts";
import { slugify } from "../lib/slug.ts";
import { StudioError } from "../lib/errors.ts";

async function tempContent(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-posts-"));
  await fs.mkdir(path.join(dir, "series"), { recursive: true });
  await fs.writeFile(path.join(dir, "series", "demo.yml"), "slug: demo\ntitle: Demo Series\n");
  return dir;
}

test("slugify makes URL-safe slugs", () => {
  assert.equal(slugify("Hello, World! Café"), "hello-world-cafe");
  assert.equal(slugify("  --  "), "");
});

test("folder names with path tricks are rejected", () => {
  for (const bad of ["../x", "a/b", "A", ""]) assert.throws(() => assertFolderName(bad), StudioError);
  assert.equal(postPath("/c", "ok-1"), path.join("/c", "posts", "ok-1", "post.md"));
});

test("creates a draft post and lists it", async () => {
  const dir = await tempContent();
  assert.deepEqual(await createPost(dir, { title: "My first post", slug: "my-first-post" }), { folder: "my-first-post" });
  const raw = await fs.readFile(postPath(dir, "my-first-post"), "utf8");
  assert.equal(raw, "---\ntitle: My first post\nslug: my-first-post\nstatus: draft\n---\n\n");
  const [item] = await listPosts(dir);
  assert.equal(item.title, "My first post");
  assert.equal(item.status, "draft");
  assert.equal(item.series, null);
  const read = await readPost(dir, "my-first-post");
  assert.equal(read.raw, raw);
  assert.equal(read.hash.length, 64);
});

test("refuses reserved, duplicate and invalid slugs, and existing folders", async () => {
  const dir = await tempContent();
  await createPost(dir, { title: "One", slug: "one" });
  await assert.rejects(createPost(dir, { title: "x", slug: "p" }), /reserved/);
  await assert.rejects(createPost(dir, { title: "x", slug: "Bad Slug" }), /lowercase/);
  await assert.rejects(createPost(dir, { title: "", slug: "empty" }), /Title is required/);
  await assert.rejects(createPost(dir, { title: "Again", slug: "one" }), /already uses/);
  await fs.mkdir(path.join(dir, "posts", "taken"), { recursive: true });
  await assert.rejects(createPost(dir, { title: "Taken", slug: "taken" }), /already exists/);
});

test("reading a missing post is a 404", async () => {
  const dir = await tempContent();
  await assert.rejects(readPost(dir, "nope"), (err: StudioError) => err.status === 404);
});

test("lists series for the series dropdown", async () => {
  const dir = await tempContent();
  assert.deepEqual(await listSeries(dir), [{ slug: "demo", title: "Demo Series" }]);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --workspace studio`
Expected: FAIL (modules missing).

- [ ] **Step 3: Implement**

`studio/lib/errors.ts`:

```ts
// An error that already knows its HTTP status, for messages meant for the author.
export class StudioError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
```

`studio/lib/config.ts`:

```ts
import path from "node:path";

export function getContentDir(): string {
  const dir = process.env.STUDIO_CONTENT_DIR;
  if (!dir) throw new Error("STUDIO_CONTENT_DIR is not set. Start the Studio with `semi studio --content-dir <path>`.");
  return path.resolve(dir);
}
```

`studio/lib/http.ts`:

```ts
import { NextResponse } from "next/server";
import { classifyError, type ErrorType } from "@semipress/cli/lib";
import { StudioError } from "./errors";

const STATUS: Record<ErrorType, number> = {
  usage: 400,
  validation: 422,
  config: 500,
  network: 502,
  conflict: 409,
  unexpected: 500,
};

export function toErrorResponse(err: unknown): NextResponse {
  if (err instanceof StudioError) {
    return NextResponse.json({ error: { type: "studio", message: err.message } }, { status: err.status });
  }
  const { type, message } = classifyError(err);
  return NextResponse.json({ error: { type, message } }, { status: STATUS[type] });
}
```

`studio/lib/slug.ts`:

```ts
// Pure, so the New post dialog can use it in the browser.
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
```

`studio/lib/posts.ts`:

```ts
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { Document } from "yaml";
import { parseFrontmatter, walkContent, RESERVED_SLUGS } from "@semipress/cli/lib";
import { StudioError } from "./errors";

export const FOLDER_RE = /^[a-z0-9-]+$/;

export function assertFolderName(folder: string): void {
  if (!FOLDER_RE.test(folder)) throw new StudioError(`Invalid post folder "${folder}"`, 400);
}

// The only way the Studio turns a request into a file path.
export function postPath(contentDir: string, folder: string): string {
  assertFolderName(folder);
  return path.join(contentDir, "posts", folder, "post.md");
}

export function hashText(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export type PostSummary = {
  folder: string;
  title: string;
  slug: string;
  status: string;
  series: string | null;
  updatedAt: string;
  error?: string;
};

export async function listPosts(contentDir: string): Promise<PostSummary[]> {
  const { posts } = await walkContent(contentDir);
  const items = await Promise.all(
    posts.map(async (file): Promise<PostSummary> => {
      const folder = path.basename(path.dirname(file));
      const [raw, stat] = await Promise.all([fs.readFile(file, "utf8"), fs.stat(file)]);
      const updatedAt = stat.mtime.toISOString();
      try {
        const { data } = parseFrontmatter(raw);
        return {
          folder,
          title: String(data.title ?? folder),
          slug: String(data.slug ?? ""),
          status: String(data.status ?? "draft"),
          series: data.series ? String(data.series) : null,
          updatedAt,
        };
      } catch (err) {
        return { folder, title: folder, slug: "", status: "invalid", series: null, updatedAt, error: (err as Error).message };
      }
    }),
  );
  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function readPost(contentDir: string, folder: string): Promise<{ raw: string; hash: string }> {
  const raw = await fs.readFile(postPath(contentDir, folder), "utf8").catch(() => {
    throw new StudioError(`Post "${folder}" not found`, 404);
  });
  return { raw, hash: hashText(raw) };
}

export async function createPost(contentDir: string, input: { title: string; slug: string }): Promise<{ folder: string }> {
  const title = String(input.title ?? "").trim();
  const slug = String(input.slug ?? "").trim();
  if (!title) throw new StudioError("Title is required", 400);
  if (!FOLDER_RE.test(slug)) throw new StudioError("Slugs use lowercase letters, digits and hyphens only", 400);
  if (RESERVED_SLUGS.has(slug)) throw new StudioError(`"${slug}" is reserved and can't be used for a post`, 400);
  if ((await listPosts(contentDir)).some((p) => p.slug === slug)) {
    throw new StudioError(`Another post already uses the slug "${slug}"`, 409);
  }
  await fs.mkdir(path.join(contentDir, "posts"), { recursive: true });
  const dir = path.join(contentDir, "posts", slug);
  try {
    await fs.mkdir(dir);
  } catch {
    throw new StudioError(`A folder named "${slug}" already exists in posts/`, 409);
  }
  const frontmatter = new Document({ title, slug, status: "draft" }).toString();
  await fs.writeFile(path.join(dir, "post.md"), `---\n${frontmatter}---\n\n`, { flag: "wx" });
  return { folder: slug };
}
```

`studio/lib/series.ts`:

```ts
import fs from "node:fs/promises";
import { parse } from "yaml";
import { walkContent } from "@semipress/cli/lib";

export type SeriesOption = { slug: string; title: string };

export async function listSeries(contentDir: string): Promise<SeriesOption[]> {
  const { series } = await walkContent(contentDir);
  const options: SeriesOption[] = [];
  for (const file of series) {
    try {
      const data = (parse(await fs.readFile(file, "utf8")) ?? {}) as Record<string, unknown>;
      if (typeof data.slug === "string") {
        options.push({ slug: data.slug, title: typeof data.title === "string" ? data.title : data.slug });
      }
    } catch {
      // An unreadable series file shows up as a publish validation error instead.
    }
  }
  return options.sort((a, b) => a.title.localeCompare(b.title));
}
```

`studio/app/api/posts/route.ts`:

```ts
import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { createPost, listPosts } from "@/lib/posts";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ posts: await listPosts(getContentDir()) });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as { title: string; slug: string };
    return NextResponse.json(await createPost(getContentDir(), input), { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `npm test --workspace studio && npx tsc --noEmit -p studio`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add studio/lib studio/app/api/posts/route.ts studio/test/posts.test.ts
git commit -s -m "feat(studio): list, read and create posts"
```

---

### Task 6: Saving safely

**Files:**
- Create: `studio/lib/frontmatter-edit.ts`, `studio/lib/save.ts`, `studio/lib/diff.ts`
- Create: `studio/app/api/posts/[folder]/route.ts`
- Test: `studio/test/save.test.ts`, `studio/test/diff.test.ts`

**Interfaces:**
- Consumes: `postPath`, `hashText`, `readPost` (Task 5), `StudioError`.
- Produces:
  - `splitPost(raw: string): { fmText: string; data: Record<string, unknown>; body: string }`
  - `type FrontmatterChanges = Record<string, unknown>` (a `null`, `""` or `[]` value deletes the key)
  - `rebuildPost(raw: string, changes: FrontmatterChanges, body: string): string`
  - `writeAtomic(file: string, content: string): Promise<void>`
  - `savePost(contentDir: string, folder: string, input: { baseRaw: string; changes: FrontmatterChanges; body: string; force?: boolean }): Promise<{ hash: string }>`
  - `isEmptyValue(v: unknown): boolean`, `diffFrontmatter(before: Record<string, unknown>, after: Record<string, unknown>): FrontmatterChanges`
  - `GET /api/posts/<folder>` → `{ raw, hash, data, body }`; `GET /api/posts/<folder>?hashOnly=1` → `{ hash }`; `PUT /api/posts/<folder>` `{ baseRaw, changes, body, force? }` → `{ hash }` or `409`.

- [ ] **Step 1: Write the failing tests**

`studio/test/save.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { rebuildPost, splitPost } from "../lib/frontmatter-edit.ts";
import { savePost } from "../lib/save.ts";
import { postPath } from "../lib/posts.ts";
import { StudioError } from "../lib/errors.ts";

const FIXTURE = [
  "---",
  "# Comments in frontmatter must survive saves.",
  'title: "How to get started: a guide"',
  "slug: hello-world",
  "description: A long description that is well over eighty characters so that line folding would show up if it happened.",
  "topics: [testing, fixtures]",
  "answers:",
  "- What is a fixture?",
  "- Why test saves?",
  "",
  "status: draft",
  "---",
  "",
  "Body paragraph.",
  "",
  ':::prompt{title="A prompt"}',
  "Ask something.",
  ":::",
  "",
].join("\n");

const changedLines = (a: string, b: string) => {
  const x = a.split("\n");
  const y = b.split("\n");
  return y.filter((line, i) => line !== x[i]);
};

test("no changes and the same body give back the exact bytes", () => {
  const { body } = splitPost(FIXTURE);
  assert.equal(rebuildPost(FIXTURE, {}, body), FIXTURE);
});

test("changing one field changes only that line", () => {
  const { body } = splitPost(FIXTURE);
  const next = rebuildPost(FIXTURE, { status: "published" }, body);
  assert.deepEqual(changedLines(FIXTURE, next), ["status: published"]);
});

test("an empty value deletes the key; a new key is added", () => {
  const { body } = splitPost(FIXTURE);
  const next = rebuildPost(FIXTURE, { topics: null, subtitle: "New subtitle" }, body);
  assert.doesNotMatch(next, /topics:/);
  assert.match(next, /subtitle: New subtitle/);
  assert.match(next, /# Comments in frontmatter must survive saves\./);
});

test("body edits keep the frontmatter bytes", () => {
  const { body } = splitPost(FIXTURE);
  const next = rebuildPost(FIXTURE, {}, body + "New line.\n");
  assert.ok(next.startsWith(FIXTURE.slice(0, FIXTURE.indexOf("---\n\nBody") + 4)));
  assert.ok(next.endsWith("New line.\n"));
});

test("CRLF files stay CRLF", () => {
  const crlf = FIXTURE.replace(/\n/g, "\r\n");
  const { body } = splitPost(crlf);
  const next = rebuildPost(crlf, { status: "published" }, body);
  assert.doesNotMatch(next.replace(/\r\n/g, ""), /\n/);
});

test("splitPost exposes the frontmatter as data", () => {
  const { data } = splitPost(FIXTURE);
  assert.equal(data.title, "How to get started: a guide");
  assert.deepEqual(data.answers, ["What is a fixture?", "Why test saves?"]);
});

async function tempPost(): Promise<{ dir: string; file: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-save-"));
  const file = postPath(dir, "hello-world");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, FIXTURE);
  return { dir, file };
}

test("savePost writes the change and leaves no temp files", async () => {
  const { dir, file } = await tempPost();
  const { body } = splitPost(FIXTURE);
  await savePost(dir, "hello-world", { baseRaw: FIXTURE, changes: { status: "published" }, body });
  assert.match(await fs.readFile(file, "utf8"), /status: published/);
  assert.deepEqual(await fs.readdir(path.dirname(file)), ["post.md"]);
});

test("savePost refuses when the file changed on disk, unless forced", async () => {
  const { dir, file } = await tempPost();
  await fs.appendFile(file, "Edited elsewhere.\n");
  const { body } = splitPost(FIXTURE);
  await assert.rejects(
    savePost(dir, "hello-world", { baseRaw: FIXTURE, changes: {}, body: body + "Mine.\n" }),
    (err: StudioError) => err.status === 409,
  );
  await savePost(dir, "hello-world", { baseRaw: FIXTURE, changes: {}, body: body + "Mine.\n", force: true });
  const saved = await fs.readFile(file, "utf8");
  assert.match(saved, /Mine\./);
  assert.doesNotMatch(saved, /Edited elsewhere/);
});
```

`studio/test/diff.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { diffFrontmatter } from "../lib/diff.ts";

test("reports changed, added and removed keys", () => {
  const before = { title: "A", topics: ["x"], status: "draft" };
  const after = { title: "B", topics: [], status: "draft", subtitle: "S" };
  assert.deepEqual(diffFrontmatter(before, after), { title: "B", topics: null, subtitle: "S" });
});

test("treats empty values as absent", () => {
  assert.deepEqual(diffFrontmatter({ subtitle: "" }, { subtitle: null }), {});
  assert.deepEqual(diffFrontmatter({}, { answers: [] }), {});
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --workspace studio`
Expected: FAIL (modules missing).

- [ ] **Step 3: Implement**

`studio/lib/diff.ts`:

```ts
// Pure, so the editor can compute what changed in the browser.
export type FrontmatterChanges = Record<string, unknown>;

export const isEmptyValue = (v: unknown): boolean =>
  v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

// Keys whose value differs. A key that became empty maps to null (delete).
export function diffFrontmatter(before: Record<string, unknown>, after: Record<string, unknown>): FrontmatterChanges {
  const changes: FrontmatterChanges = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = isEmptyValue(before[key]) ? undefined : before[key];
    const b = isEmptyValue(after[key]) ? undefined : after[key];
    if (JSON.stringify(a) !== JSON.stringify(b)) changes[key] = b === undefined ? null : b;
  }
  return changes;
}
```

`studio/lib/frontmatter-edit.ts`:

```ts
// Edits frontmatter in place with the yaml Document API, so comments, key
// order and quoting of untouched fields survive. With no changes, the
// original bytes are reused exactly.
import { parseDocument } from "yaml";
import { isEmptyValue, type FrontmatterChanges } from "./diff";

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

function match(raw: string): RegExpMatchArray {
  const m = raw.match(FM_RE);
  if (!m) throw new Error("File has no YAML frontmatter block (expected a leading --- ... --- section)");
  return m;
}

export function splitPost(raw: string): { fmText: string; data: Record<string, unknown>; body: string } {
  const m = match(raw);
  const doc = parseDocument(m[1]);
  if (doc.errors.length) throw new Error(`Invalid frontmatter: ${doc.errors[0].message}`);
  return { fmText: m[1], data: (doc.toJS() ?? {}) as Record<string, unknown>, body: raw.slice(m[0].length) };
}

export function rebuildPost(raw: string, changes: FrontmatterChanges, body: string): string {
  const m = match(raw);
  const keys = Object.keys(changes);
  if (keys.length === 0) return m[0] + body;

  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const fmText = m[1].replace(/\r\n/g, "\n");
  const doc = parseDocument(fmText);
  for (const key of keys) {
    const value = changes[key];
    if (isEmptyValue(value)) doc.delete(key);
    else doc.set(key, value);
  }
  const next = doc
    .toString({
      lineWidth: 0, // never fold long strings
      flowCollectionPadding: false, // keep [a, b], not [ a, b ]
      indentSeq: !/^- /m.test(fmText), // match the file's list indentation
    })
    .replace(/\n$/, "")
    .replace(/\n/g, eol);
  return `---${eol}${next}${eol}---${eol}${body}`;
}
```

`studio/lib/save.ts`:

```ts
import fs from "node:fs/promises";
import path from "node:path";
import { StudioError } from "./errors";
import { hashText, postPath } from "./posts";
import { rebuildPost } from "./frontmatter-edit";
import type { FrontmatterChanges } from "./diff";

// Write a temp file next to the target, then rename: a crash can't leave a half-written post.md.
export async function writeAtomic(file: string, content: string): Promise<void> {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`);
  await fs.writeFile(tmp, content, "utf8");
  await fs.rename(tmp, file);
}

// baseRaw is the file as the editor loaded it. If the file on disk differs,
// someone else edited it: refuse unless the author chose "Keep mine".
export async function savePost(
  contentDir: string,
  folder: string,
  input: { baseRaw: string; changes: FrontmatterChanges; body: string; force?: boolean },
): Promise<{ hash: string }> {
  const file = postPath(contentDir, folder);
  const current = await fs.readFile(file, "utf8").catch(() => {
    throw new StudioError(`Post "${folder}" not found`, 404);
  });
  if (!input.force && hashText(current) !== hashText(input.baseRaw)) {
    throw new StudioError("This file changed outside the Studio", 409);
  }
  const next = rebuildPost(input.baseRaw, input.changes, input.body);
  if (next !== current) await writeAtomic(file, next);
  return { hash: hashText(next) };
}
```

`studio/app/api/posts/[folder]/route.ts`:

```ts
import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { readPost } from "@/lib/posts";
import { splitPost } from "@/lib/frontmatter-edit";
import { savePost } from "@/lib/save";
import { toErrorResponse } from "@/lib/http";
import { StudioError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ folder: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    const { folder } = await params;
    const { raw, hash } = await readPost(getContentDir(), folder);
    if (new URL(request.url).searchParams.get("hashOnly") === "1") return NextResponse.json({ hash });
    let parts;
    try {
      parts = splitPost(raw);
    } catch (err) {
      throw new StudioError((err as Error).message, 422);
    }
    return NextResponse.json({ raw, hash, data: parts.data, body: parts.body });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    const { folder } = await params;
    const input = (await request.json()) as { baseRaw: string; changes: Record<string, unknown>; body: string; force?: boolean };
    return NextResponse.json(await savePost(getContentDir(), folder, input));
  } catch (err) {
    return toErrorResponse(err);
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `npm test --workspace studio && npx tsc --noEmit -p studio`
Expected: PASS. If "changing one field changes only that line" fails because the `yaml` package rewrote an untouched line, adjust the `toString` options (not the test) until only the edited line differs.

- [ ] **Step 5: Commit**

```bash
git add studio/lib/frontmatter-edit.ts studio/lib/save.ts studio/lib/diff.ts "studio/app/api/posts/[folder]/route.ts" studio/test/save.test.ts studio/test/diff.test.ts
git commit -s -m "feat(studio): save posts atomically, keep frontmatter formatting, detect outside edits"
```

---

### Task 7: Preview and diagram images

**Files:**
- Create: `studio/lib/preview.ts`, `studio/lib/diagrams.ts`
- Create: `studio/app/api/preview/route.ts`, `studio/app/api/diagram/route.ts`
- Test: `studio/test/preview.test.ts`

**Interfaces:**
- Consumes: `parseBody`, `renderHtml`, `renderDiagramToPng`, `getWatermark` from `@semipress/cli/lib`; `StudioError`.
- Produces:
  - `diagramPreviewUrl(src: string): string` → `/api/diagram?src=<encoded>`
  - `renderPreview(body: string): string`
  - `resolveDiagramPath(contentDir: string, src: string): string`
  - `renderDiagramPreview(contentDir: string, src: string, render?: typeof renderDiagramToPng): Promise<Buffer>` (cached by file bytes + watermark)
  - `POST /api/preview` `{ body }` → `{ html }`; `GET /api/diagram?src=…` → `image/png`

The preview shows each diagram as the real rendered PNG (same crop and watermark as publishing), rendered on first view and cached.

- [ ] **Step 1: Write the failing tests**

`studio/test/preview.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { renderPreview } from "../lib/preview.ts";
import { renderDiagramPreview, resolveDiagramPath } from "../lib/diagrams.ts";
import { StudioError } from "../lib/errors.ts";

test("renders prompt blocks and points diagrams at the preview route", () => {
  const html = renderPreview(
    ':::prompt{title="Ask"}\nDo it.\n:::\n\n::diagram{src="diagrams/demo/box.svg" alt="Box" caption="A box"}\n',
  );
  assert.match(html, /prompt-block/);
  assert.match(html, /src="\/api\/diagram\?src=diagrams%2Fdemo%2Fbox\.svg"/);
  assert.match(html, /A box/);
});

test("rejects diagram paths outside diagrams/<topic>/<file>", () => {
  for (const bad of ["../site.yml", "diagrams/a/../../x", "posts/a/post.md", "diagrams/x.svg"]) {
    assert.throws(() => resolveDiagramPath("/c", bad), StudioError);
  }
});

test("renders each diagram once and serves repeats from the cache", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-diagram-"));
  await fs.mkdir(path.join(dir, "diagrams", "demo"), { recursive: true });
  await fs.writeFile(path.join(dir, "diagrams", "demo", "box.svg"), "<svg/>");
  let calls = 0;
  const fakeRender = async () => {
    calls++;
    return { png: Buffer.from("png"), width: 1, height: 1 };
  };
  const first = await renderDiagramPreview(dir, "diagrams/demo/box.svg", fakeRender);
  const second = await renderDiagramPreview(dir, "diagrams/demo/box.svg", fakeRender);
  assert.equal(first.toString(), "png");
  assert.equal(second.toString(), "png");
  assert.equal(calls, 1);
  await assert.rejects(renderDiagramPreview(dir, "diagrams/demo/missing.svg", fakeRender), (e: StudioError) => e.status === 404);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --workspace studio`
Expected: FAIL (modules missing).

- [ ] **Step 3: Implement**

`studio/lib/preview.ts`:

```ts
import { parseBody, renderHtml } from "@semipress/cli/lib";

type Node = { type: string; name?: string; attributes?: Record<string, string>; children?: Node[] };

function collectDiagramSrcs(node: Node, out: string[] = []): string[] {
  if (node.type === "leafDirective" && node.name === "diagram" && node.attributes?.src) out.push(node.attributes.src);
  for (const child of node.children ?? []) collectDiagramSrcs(child, out);
  return out;
}

export function diagramPreviewUrl(src: string): string {
  return `/api/diagram?src=${encodeURIComponent(src)}`;
}

// The same renderer the sync uses, with diagram images served by the Studio.
export function renderPreview(body: string): string {
  const tree = parseBody(body);
  const urls = new Map(collectDiagramSrcs(tree as unknown as Node).map((src) => [src, diagramPreviewUrl(src)]));
  return renderHtml(tree, urls);
}
```

`studio/lib/diagrams.ts`:

```ts
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { getWatermark, renderDiagramToPng } from "@semipress/cli/lib";
import { StudioError } from "./errors";

// Same rule as the sync: exactly diagrams/<topic>/<file>.
const DIAGRAM_SRC_RE = /^diagrams\/[^/]+\/[^/]+$/;
const cache = new Map<string, Buffer>();

export function resolveDiagramPath(contentDir: string, src: string): string {
  if (!DIAGRAM_SRC_RE.test(src) || src.split("/").includes("..")) {
    throw new StudioError(`Invalid diagram path "${src}"`, 400);
  }
  return path.join(contentDir, src);
}

export async function renderDiagramPreview(
  contentDir: string,
  src: string,
  render: typeof renderDiagramToPng = renderDiagramToPng,
): Promise<Buffer> {
  const file = resolveDiagramPath(contentDir, src);
  const bytes = await fs.readFile(file).catch(() => {
    throw new StudioError(`Diagram not found: ${src}`, 404);
  });
  const watermark = await getWatermark(path.join(contentDir, "site.yml")).catch(() => null);
  const key = createHash("sha256").update(src).update(bytes).update(watermark?.bytes ?? "").digest("hex");
  const cached = cache.get(key);
  if (cached) return cached;
  const { png } = await render(file, { watermarkPath: watermark?.absPath ?? null });
  cache.set(key, png);
  return png;
}
```

`studio/app/api/preview/route.ts`:

```ts
import { NextResponse } from "next/server";
import { renderPreview } from "@/lib/preview";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { body } = (await request.json()) as { body: string };
    return NextResponse.json({ html: renderPreview(String(body ?? "")) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
```

`studio/app/api/diagram/route.ts`:

```ts
import { getContentDir } from "@/lib/config";
import { renderDiagramPreview } from "@/lib/diagrams";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const src = new URL(request.url).searchParams.get("src") ?? "";
    const png = await renderDiagramPreview(getContentDir(), src);
    return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "no-store" } });
  } catch (err) {
    return toErrorResponse(err);
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `npm test --workspace studio && npx tsc --noEmit -p studio`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add studio/lib/preview.ts studio/lib/diagrams.ts studio/app/api/preview studio/app/api/diagram studio/test/preview.test.ts
git commit -s -m "feat(studio): render previews and diagram images like the site"
```

---

### Task 8: Post list screen and New post

**Files:**
- Create: `studio/lib/client.ts`, `studio/lib/ui.ts`, `studio/components/Header.tsx`, `studio/components/PostList.tsx`, `studio/components/NewPostDialog.tsx`
- Modify: `studio/app/page.tsx` (replace the Task 3 placeholder)

**Interfaces:**
- Consumes: `GET/POST /api/posts` (Task 5), `slugify` (Task 5).
- Produces:
  - `class ApiError extends Error { status: number; data: unknown }`, `api<T>(url: string, init?: RequestInit): Promise<T>`
  - `INPUT` class string
  - `<Header>{children}</Header>` — a sticky bar; children render on the right (Tasks 11 and 12 pass `GitStatus` and `PublishButton`).

This task is UI; the end-to-end tests in Task 13 cover it.

- [ ] **Step 1: Implement the client helpers**

`studio/lib/client.ts`:

```ts
// Browser-side fetch: JSON in, JSON out, API errors become ApiError.
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly data: unknown) {
    super(message);
  }
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = (data as { error?: { message?: string } })?.error?.message ?? `Request failed (${response.status})`;
    throw new ApiError(message, response.status, data);
  }
  return data as T;
}
```

`studio/lib/ui.ts`:

```ts
export const INPUT = "w-full rounded border border-neutral-300 bg-white px-3 py-2 text-sm";
```

- [ ] **Step 2: Implement the components**

`studio/components/Header.tsx`:

```tsx
import Link from "next/link";
import type { ReactNode } from "react";

export function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex items-center justify-between border-b border-neutral-200 bg-paper/95 px-6 py-3 backdrop-blur">
      <Link href="/" className="font-serif text-lg font-semibold">
        Semipress Studio
      </Link>
      <div className="flex items-center gap-4">{children}</div>
    </header>
  );
}
```

`studio/components/NewPostDialog.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/client";
import { slugify } from "@/lib/slug";
import { INPUT } from "@/lib/ui";

export function NewPostDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const effectiveSlug = slugEdited ? slug : slugify(title);

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { folder } = await api<{ folder: string }>("/api/posts", {
        method: "POST",
        body: JSON.stringify({ title, slug: effectiveSlug }),
      });
      router.push(`/posts/${folder}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/30" role="dialog" aria-label="New post">
      <form onSubmit={create} className="w-full max-w-md space-y-4 rounded-lg bg-paper p-6 shadow-xl">
        <h2 className="font-serif text-xl font-semibold">New post</h2>
        <label className="block text-sm">
          Title
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className={`mt-1 ${INPUT}`} />
        </label>
        <label className="block text-sm">
          Slug
          <input
            value={effectiveSlug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value);
            }}
            className={`mt-1 font-mono ${INPUT}`}
          />
          <span className="mt-1 block text-xs text-muted">The post's address: /p/{effectiveSlug || "…"}</span>
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded px-4 py-2 text-sm">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !title.trim() || !effectiveSlug}
            className="rounded bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Create
          </button>
        </div>
      </form>
    </div>
  );
}
```

`studio/components/PostList.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { NewPostDialog } from "./NewPostDialog";

type PostSummary = {
  folder: string;
  title: string;
  slug: string;
  status: string;
  series: string | null;
  updatedAt: string;
  error?: string;
};

const STATUS_STYLES: Record<string, string> = {
  published: "bg-green-100 text-green-800",
  scheduled: "bg-amber-100 text-amber-800",
  draft: "bg-neutral-100 text-neutral-700",
  invalid: "bg-red-100 text-red-800",
};

export function PostList() {
  const [posts, setPosts] = useState<PostSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    api<{ posts: PostSummary[] }>("/api/posts")
      .then((r) => setPosts(r.posts))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <section>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-serif text-2xl font-semibold">Posts</h1>
        <button onClick={() => setCreating(true)} className="rounded bg-accent px-4 py-2 text-sm font-medium text-white">
          New post
        </button>
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {posts === null && !error && <p className="text-muted">Loading…</p>}
      {posts?.length === 0 && <p className="text-muted">No posts yet. Create your first one.</p>}
      {posts && posts.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted">
            <tr>
              <th className="py-2">Title</th>
              <th>Slug</th>
              <th>Status</th>
              <th>Series</th>
              <th>Edited</th>
            </tr>
          </thead>
          <tbody>
            {posts.map((p) => (
              <tr key={p.folder} className="border-b hover:bg-neutral-50">
                <td className="py-2">
                  <Link href={`/posts/${p.folder}`} className="font-medium hover:underline">
                    {p.title}
                  </Link>
                  {p.error && <span className="ml-2 text-xs text-red-700">{p.error}</span>}
                </td>
                <td className="font-mono text-xs">{p.slug}</td>
                <td>
                  <span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLES[p.status] ?? STATUS_STYLES.draft}`}>{p.status}</span>
                </td>
                <td>{p.series ?? "—"}</td>
                <td className="text-muted">{new Date(p.updatedAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {creating && <NewPostDialog onClose={() => setCreating(false)} />}
    </section>
  );
}
```

Replace `studio/app/page.tsx`:

```tsx
import { Header } from "@/components/Header";
import { PostList } from "@/components/PostList";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl px-6 py-8">
        <PostList />
      </main>
    </>
  );
}
```

- [ ] **Step 3: Typecheck and try it**

Run: `npx tsc --noEmit -p studio`
Expected: no output.

Run `npm run semi -- studio --content-dir <throwaway content folder>`; check the list loads, and New post creates `posts/<slug>/post.md` and opens `/posts/<slug>` (a 404 until Task 9).

- [ ] **Step 4: Commit**

```bash
git add studio/lib/client.ts studio/lib/ui.ts studio/components studio/app/page.tsx
git commit -s -m "feat(studio): post list and New post dialog"
```

---

### Task 9: Post editor

**Files:**
- Create: `studio/app/posts/[folder]/page.tsx`
- Create: `studio/components/editor/PostEditor.tsx`, `DetailsForm.tsx`, `FieldControl.tsx`, `YamlBox.tsx`, `Preview.tsx`

**Interfaces:**
- Consumes: `GET/PUT /api/posts/<folder>`, `GET ?hashOnly=1` (Task 6), `POST /api/preview` (Task 7), `diffFrontmatter` (Task 6), `listSeries`/`SeriesOption` (Task 5), `FrontmatterField` (Task 2), `api`/`ApiError`/`INPUT`/`Header` (Task 8).
- Produces:
  - `<PostEditor folder fields seriesOptions />`
  - `<DetailsForm fields data onChange seriesOptions top? renderAfterField? />` — `top` renders above the fields; `renderAfterField(name)` renders under each field (Task 10 uses both).
  - In `PostEditor`: `setField(name, value)`, `save(force?: boolean): Promise<boolean>`, `dirty: boolean`, and the `<Header />` element that Tasks 11 and 12 fill.

- [ ] **Step 1: Implement the form controls**

`studio/components/editor/YamlBox.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { parse, stringify } from "yaml";
import { INPUT } from "@/lib/ui";

const toText = (value: unknown) => (value === undefined || value === null ? "" : stringify(value).trimEnd());

// For fields without a dedicated control (faq, attributes, unknown keys): edit as YAML, applied on blur.
export function YamlBox({ id, value, onChange }: { id: string; value: unknown; onChange: (value: unknown) => void }) {
  const [text, setText] = useState(() => toText(value));
  const [error, setError] = useState<string | null>(null);
  const serialized = JSON.stringify(value ?? null);

  useEffect(() => {
    setText(toText(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized]);

  function commit() {
    try {
      const parsed = text.trim() === "" ? null : parse(text);
      setError(null);
      if (JSON.stringify(parsed ?? null) !== serialized) onChange(parsed);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div>
      <textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        rows={4}
        spellCheck={false}
        className={`${INPUT} font-mono text-xs`}
      />
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
```

`studio/components/editor/FieldControl.tsx`:

```tsx
"use client";

import type { ReactNode } from "react";
import type { FrontmatterField } from "@semipress/cli/lib";
import type { SeriesOption } from "@/lib/series";
import { INPUT } from "@/lib/ui";
import { YamlBox } from "./YamlBox";

// datetime-local needs YYYY-MM-DDTHH:MM; a date-only value shows as midnight.
function toDateTimeLocal(value: unknown): string {
  if (typeof value !== "string") return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T00:00`;
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) ? value.slice(0, 16) : "";
}

function StringList({ id, value, onChange }: { id: string; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div id={id} className="space-y-2">
      {value.map((item, i) => (
        <div key={i} className="flex gap-2">
          <input value={item} onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value : v)))} className={INPUT} />
          <button type="button" aria-label="Remove" onClick={() => onChange(value.filter((_, j) => j !== i))} className="px-2 text-muted">
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, ""])} className="text-sm text-accent">
        + Add
      </button>
    </div>
  );
}

export function FieldControl({
  field,
  value,
  onChange,
  seriesOptions,
}: {
  field: FrontmatterField;
  value: unknown;
  onChange: (value: unknown) => void;
  seriesOptions: SeriesOption[];
}) {
  const id = `field-${field.name}`;
  let control: ReactNode;

  if (field.name === "series") {
    control = (
      <select id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || null)} className={INPUT}>
        <option value="">None</option>
        {seriesOptions.map((s) => (
          <option key={s.slug} value={s.slug}>
            {s.title}
          </option>
        ))}
      </select>
    );
  } else if (field.type.includes("|")) {
    const options = field.type.split("|").map((s) => s.trim());
    control = (
      <select id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || null)} className={INPUT}>
        <option value="">—</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  } else if (field.type === "boolean") {
    control = <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />;
  } else if (field.type === "number") {
    control = (
      <input
        id={id}
        type="number"
        value={value === undefined || value === null ? "" : String(value)}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        className={INPUT}
      />
    );
  } else if (field.type === "date") {
    control = (
      <input id={id} type="datetime-local" value={toDateTimeLocal(value)} onChange={(e) => onChange(e.target.value || null)} className={INPUT} />
    );
  } else if (field.type === "string[]") {
    control = <StringList id={id} value={Array.isArray(value) ? value.map(String) : []} onChange={onChange} />;
  } else if (field.type === "string") {
    control =
      field.name === "summary" || field.name === "description" ? (
        <textarea id={id} rows={field.name === "summary" ? 4 : 2} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={INPUT} />
      ) : (
        <input id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={INPUT} />
      );
  } else {
    control = <YamlBox id={id} value={value} onChange={onChange} />;
  }

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {field.label ?? field.name}
        {field.required && <span className="text-red-700"> *</span>}
      </label>
      {control}
      {field.description && <p className="text-xs text-muted">{field.description}</p>}
    </div>
  );
}
```

`studio/components/editor/DetailsForm.tsx`:

```tsx
"use client";

import type { ReactNode } from "react";
import type { FrontmatterField } from "@semipress/cli/lib";
import type { SeriesOption } from "@/lib/series";
import { isEmptyValue } from "@/lib/diff";
import { FieldControl } from "./FieldControl";
import { YamlBox } from "./YamlBox";

export function DetailsForm({
  fields,
  data,
  onChange,
  seriesOptions,
  top,
  renderAfterField,
}: {
  fields: FrontmatterField[];
  data: Record<string, unknown>;
  onChange: (name: string, value: unknown) => void;
  seriesOptions: SeriesOption[];
  top?: ReactNode;
  renderAfterField?: (name: string) => ReactNode;
}) {
  const known = new Set(fields.map((f) => f.name));
  const other = Object.fromEntries(Object.entries(data).filter(([k]) => !known.has(k)));
  const visible = fields.filter((f) => f.name !== "series_order" || !isEmptyValue(data.series));

  // Keys the schema doesn't know are edited together as one YAML mapping.
  function changeOther(next: unknown) {
    const obj = next && typeof next === "object" && !Array.isArray(next) ? (next as Record<string, unknown>) : {};
    for (const key of Object.keys(other)) if (!(key in obj)) onChange(key, null);
    for (const [key, value] of Object.entries(obj)) if (!known.has(key)) onChange(key, value);
  }

  return (
    <div className="space-y-5">
      {top}
      {visible.map((field) => (
        <div key={field.name}>
          <FieldControl field={field} value={data[field.name]} onChange={(v) => onChange(field.name, v)} seriesOptions={seriesOptions} />
          {renderAfterField?.(field.name)}
        </div>
      ))}
      <div className="space-y-1">
        <label htmlFor="field-other" className="block text-sm font-medium">
          Other fields
        </label>
        <YamlBox id="field-other" value={Object.keys(other).length ? other : null} onChange={changeOther} />
        <p className="text-xs text-muted">Frontmatter the Studio has no form for. Kept as written.</p>
      </div>
    </div>
  );
}
```

`studio/components/editor/Preview.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

export function Preview({ title, subtitle, body }: { title: string; subtitle: string; body: string }) {
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const r = await api<{ html: string }>("/api/preview", { method: "POST", body: JSON.stringify({ body }) });
        setHtml(r.html);
        setError(null);
      } catch (err) {
        setError((err as Error).message);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [body]);

  return (
    <article className="mx-auto max-w-[680px]" aria-label="Preview">
      <h1 className="font-serif text-4xl font-semibold leading-tight">{title || "Untitled"}</h1>
      {subtitle && <p className="mt-3 text-xl text-muted">{subtitle}</p>}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          Preview failed: {error}
        </p>
      )}
      <div
        className="prose prose-lg mt-8 max-w-none prose-headings:font-serif prose-a:text-accent prose-a:no-underline hover:prose-a:underline prose-code:before:content-none prose-code:after:content-none"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </article>
  );
}
```

- [ ] **Step 2: Implement the editor**

`studio/components/editor/PostEditor.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { FrontmatterField } from "@semipress/cli/lib";
import type { SeriesOption } from "@/lib/series";
import { api, ApiError } from "@/lib/client";
import { diffFrontmatter } from "@/lib/diff";
import { Header } from "@/components/Header";
import { DetailsForm } from "./DetailsForm";
import { Preview } from "./Preview";

type Loaded = { raw: string; hash: string; data: Record<string, unknown>; body: string };

function Banner({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="border-b bg-amber-50 px-6 py-2 text-sm text-amber-900">
      {children}
    </div>
  );
}

export function PostEditor({ folder, fields, seriesOptions }: { folder: string; fields: FrontmatterField[]; seriesOptions: SeriesOption[] }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [data, setData] = useState<Record<string, unknown>>({});
  const [body, setBody] = useState("");
  const [tab, setTab] = useState<"details" | "write">("write");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [externalChange, setExternalChange] = useState(false);

  const load = useCallback(async () => {
    const r = await api<Loaded>(`/api/posts/${folder}`);
    setLoaded(r);
    setData(r.data);
    setBody(r.body);
    setConflict(false);
    setExternalChange(false);
    setError(null);
  }, [folder]);

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, [load]);

  const changes = useMemo(() => (loaded ? diffFrontmatter(loaded.data, data) : {}), [loaded, data]);
  const dirty = !!loaded && (Object.keys(changes).length > 0 || body !== loaded.body);

  const setField = useCallback((name: string, value: unknown) => setData((d) => ({ ...d, [name]: value })), []);

  const save = useCallback(
    async (force = false): Promise<boolean> => {
      if (!loaded) return false;
      setSaving(true);
      setError(null);
      try {
        await api<{ hash: string }>(`/api/posts/${folder}`, {
          method: "PUT",
          body: JSON.stringify({ baseRaw: loaded.raw, changes, body, force }),
        });
        await load();
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) setConflict(true);
        else setError((err as Error).message);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [loaded, folder, changes, body, load],
  );

  // Warn early when another editor (or Claude Code) changes the file.
  useEffect(() => {
    if (!loaded) return;
    const timer = setInterval(async () => {
      try {
        const { hash } = await api<{ hash: string }>(`/api/posts/${folder}?hashOnly=1`);
        if (hash !== loaded.hash) setExternalChange(true);
      } catch {
        // A failed check is retried on the next tick.
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [loaded, folder]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  if (error && !loaded) {
    return (
      <p role="alert" className="p-6 text-red-700">
        {error}
      </p>
    );
  }
  if (!loaded) return <p className="p-6 text-muted">Loading…</p>;

  const slug = typeof data.slug === "string" ? data.slug : "";

  return (
    <div className="flex h-screen flex-col">
      <Header />
      <div className="flex items-center gap-3 border-b px-6 py-2">
        <Link
          href="/"
          onClick={(e) => {
            if (dirty && !window.confirm("You have unsaved changes. Leave anyway?")) e.preventDefault();
          }}
          className="text-sm text-muted"
        >
          ← Posts
        </Link>
        <span className="truncate font-medium">{String(data.title ?? folder)}</span>
        {dirty && <span className="text-sm text-amber-700">● Unsaved</span>}
        <button
          onClick={() => save()}
          disabled={!dirty || saving}
          className="ml-auto rounded bg-ink px-4 py-1.5 text-sm text-white disabled:opacity-40"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      {externalChange && !conflict && (
        <Banner>
          This file changed outside the Studio.{" "}
          <button onClick={() => load()} className="underline">
            Reload
          </button>{" "}
          to see the new version{dirty ? " (your unsaved edits will be lost)" : ""}.
        </Banner>
      )}
      {conflict && (
        <Banner>
          This file changed outside the Studio, so it wasn't saved.{" "}
          <button onClick={() => load()} className="underline">
            Reload
          </button>{" "}
          (lose your Studio edits) or{" "}
          <button onClick={() => save(true)} className="underline">
            Keep mine
          </button>{" "}
          (overwrite).
        </Banner>
      )}
      {slug && slug !== folder && (
        <Banner>
          The slug &quot;{slug}&quot; doesn&apos;t match the folder name &quot;{folder}&quot;. The post publishes at /p/{slug}; the folder isn&apos;t renamed.
        </Banner>
      )}
      {error && (
        <p role="alert" className="px-6 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-2">
        <div className="flex min-h-0 flex-col border-r">
          <div className="flex gap-4 border-b px-6 text-sm" role="tablist">
            {(["details", "write"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`py-2 ${tab === t ? "border-b-2 border-ink font-medium" : "text-muted"}`}
              >
                {t === "details" ? "Details" : "Write"}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            {tab === "details" ? (
              <DetailsForm fields={fields} data={data} onChange={setField} seriesOptions={seriesOptions} />
            ) : (
              <textarea
                aria-label="Post body (Markdown)"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="h-full min-h-[60vh] w-full resize-none bg-transparent font-mono text-sm leading-relaxed outline-none"
              />
            )}
          </div>
        </div>
        <div className="min-h-0 overflow-y-auto p-8">
          <Preview title={String(data.title ?? "")} subtitle={typeof data.subtitle === "string" ? data.subtitle : ""} body={body} />
        </div>
      </div>
    </div>
  );
}
```

`studio/app/posts/[folder]/page.tsx`:

```tsx
import { getSchema } from "@semipress/cli/lib";
import { getContentDir } from "@/lib/config";
import { listSeries } from "@/lib/series";
import { PostEditor } from "@/components/editor/PostEditor";

export const dynamic = "force-dynamic";

export default async function EditorPage({ params }: { params: Promise<{ folder: string }> }) {
  const { folder } = await params;
  const fields = getSchema().post.frontmatter;
  const seriesOptions = await listSeries(getContentDir());
  return <PostEditor folder={folder} fields={fields} seriesOptions={seriesOptions} />;
}
```

- [ ] **Step 3: Typecheck and try it**

Run: `npx tsc --noEmit -p studio && npm test --workspace studio`
Expected: no type errors; tests pass.

With the Studio running against a throwaway content folder: open a post, change a field and the body, see the preview update, Save, and confirm with `git diff` in the content folder that only the edited lines changed. Edit the file in another editor and confirm the banner appears within about five seconds.

- [ ] **Step 4: Commit**

```bash
git add studio/components/editor "studio/app/posts/[folder]/page.tsx"
git commit -s -m "feat(studio): post editor with schema-driven form, Markdown body and live preview"
```

---

### Task 10: Suggest metadata

**Files:**
- Create: `studio/lib/suggest.ts`, `studio/app/api/suggest/route.ts`, `studio/components/editor/suggestions.tsx`, `studio/test/fixtures/fake-claude.mjs`
- Modify: `studio/components/editor/PostEditor.tsx`
- Test: `studio/test/suggest.test.ts`

**Interfaces:**
- Consumes: `getSchema` (field descriptions), `DetailsForm`'s `top` and `renderAfterField` (Task 9), `StudioError`.
- Produces:
  - `SUGGEST_FIELDS = ["description", "summary", "answers", "faq", "topics"] as const`
  - `type Suggestion = { description: string; summary: string; answers: string[]; faq: { q: string; a: string }[]; topics: string[] }`
  - `SUGGEST_SCHEMA` (JSON Schema object)
  - `buildSuggestPrompt(input: { body: string; frontmatter: Record<string, unknown>; fieldHelp: Record<string, string>; instructions?: string }): string`
  - `parseClaudeOutput(stdout: string): Suggestion`
  - `class SuggestUnavailableError extends StudioError` (status 503)
  - `runClaude(prompt: string, opts?: { bin?: string; timeoutMs?: number }): Promise<string>` — binary from `opts.bin`, else `STUDIO_CLAUDE_BIN`, else `claude`
  - `isClaudeAvailable(bin?: string): Promise<boolean>`
  - `suggestMetadata(input, opts?): Promise<Suggestion>`
  - `GET /api/suggest` → `{ available: boolean }`; `POST /api/suggest` `{ body, frontmatter, instructions }` → `{ suggestion }`
  - `useSuggestions({ body, data, setData })` → `{ panel: ReactNode; renderAfterField: (name: string) => ReactNode; clearUndo: () => void }`

- [ ] **Step 1: Create the fake `claude` for tests**

`studio/test/fixtures/fake-claude.mjs`:

```js
#!/usr/bin/env node
// Stands in for `claude` in tests: checks the flags the Studio must pass and prints a fixed answer.
const args = process.argv.slice(2);
if (args[0] === "--version") {
  console.log("0.0.0 (fake)");
  process.exit(0);
}
for (const flag of ["-p", "--output-format", "--json-schema", "--no-session-persistence", "--tools"]) {
  if (!args.includes(flag)) {
    console.error(`fake-claude: missing ${flag}`);
    process.exit(2);
  }
}
if (args[args.indexOf("--tools") + 1] !== "") {
  console.error("fake-claude: tools must be disabled");
  process.exit(2);
}
const prompt = args[args.indexOf("-p") + 1];
if (prompt.includes("PLEASE FAIL")) {
  console.log(JSON.stringify({ type: "result", is_error: true, result: "fake failure" }));
  process.exit(1);
}
const structured_output = {
  description: "A fake description.",
  summary: "A fake summary.",
  answers: ["What is a fake?"],
  faq: [{ q: "Is this fake?", a: "Yes." }],
  topics: ["testing"],
};
console.log(JSON.stringify({ type: "result", is_error: false, result: JSON.stringify(structured_output), structured_output }));
```

Run: `chmod +x studio/test/fixtures/fake-claude.mjs`

- [ ] **Step 2: Write the failing tests**

`studio/test/suggest.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSuggestPrompt, isClaudeAvailable, parseClaudeOutput, suggestMetadata, SuggestUnavailableError } from "../lib/suggest.ts";

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "fake-claude.mjs");
const input = { body: "Post body.", frontmatter: { title: "T" }, fieldHelp: { answers: "Questions this post answers" } };

test("the prompt includes the body, field help and instructions", () => {
  const prompt = buildSuggestPrompt({ ...input, instructions: "Make it punchier" });
  assert.match(prompt, /Post body\./);
  assert.match(prompt, /answers: Questions this post answers/);
  assert.match(prompt, /Make it punchier/);
  assert.doesNotMatch(buildSuggestPrompt(input), /Extra instructions/);
});

test("parses structured_output, or JSON inside result", () => {
  const value = { description: "d", summary: "s", answers: [], faq: [], topics: [] };
  assert.deepEqual(parseClaudeOutput(JSON.stringify({ structured_output: value })), value);
  assert.deepEqual(parseClaudeOutput(JSON.stringify({ result: JSON.stringify(value) })), value);
  assert.throws(() => parseClaudeOutput("not json"), /isn't JSON/);
  assert.throws(() => parseClaudeOutput(JSON.stringify({ is_error: true, result: "boom" })), /boom/);
  assert.throws(() => parseClaudeOutput(JSON.stringify({ structured_output: { description: "d" } })), /missing/);
});

test("runs the fake claude end to end", async () => {
  const suggestion = await suggestMetadata(input, { bin: FAKE });
  assert.equal(suggestion.description, "A fake description.");
  assert.deepEqual(suggestion.faq, [{ q: "Is this fake?", a: "Yes." }]);
});

test("reports Claude's own error message", async () => {
  await assert.rejects(suggestMetadata({ ...input, body: "PLEASE FAIL" }, { bin: FAKE }), /fake failure/);
});

test("a missing claude command is reported as unavailable", async () => {
  await assert.rejects(suggestMetadata(input, { bin: "/nonexistent/claude" }), SuggestUnavailableError);
  assert.equal(await isClaudeAvailable("/nonexistent/claude"), false);
  assert.equal(await isClaudeAvailable(FAKE), true);
});
```

- [ ] **Step 3: Run them to verify they fail**

Run: `npm test --workspace studio`
Expected: FAIL (`../lib/suggest.ts` missing).

- [ ] **Step 4: Implement `studio/lib/suggest.ts`**

```ts
// Suggest metadata: headless Claude Code on the author's machine, with the
// author's own Claude plan (no API key) and no tools, so it can only answer.
import { execFile } from "node:child_process";
import { StudioError } from "./errors";

export const SUGGEST_FIELDS = ["description", "summary", "answers", "faq", "topics"] as const;

export type Suggestion = {
  description: string;
  summary: string;
  answers: string[];
  faq: { q: string; a: string }[];
  topics: string[];
};

const stringList = { type: "array", items: { type: "string" } };

export const SUGGEST_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [...SUGGEST_FIELDS],
  properties: {
    description: { type: "string", maxLength: 160 },
    summary: { type: "string" },
    answers: stringList,
    faq: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["q", "a"],
        properties: { q: { type: "string" }, a: { type: "string" } },
      },
    },
    topics: stringList,
  },
};

export class SuggestUnavailableError extends StudioError {
  constructor(message: string) {
    super(message, 503);
  }
}

export function buildSuggestPrompt(input: {
  body: string;
  frontmatter: Record<string, unknown>;
  fieldHelp: Record<string, string>;
  instructions?: string;
}): string {
  const lines = [
    "You write metadata for a blog post. Read the post and answer with JSON only, matching the schema you were given.",
    "",
    "Fields:",
    ...SUGGEST_FIELDS.map((f) => `- ${f}: ${input.fieldHelp[f] ?? ""}`),
    "",
    "Use the post's own terminology. Don't add facts that aren't in the post. Keep description under 160 characters.",
  ];
  if (input.instructions?.trim()) lines.push("", `Extra instructions from the author: ${input.instructions.trim()}`);
  lines.push("", "Current frontmatter (JSON):", JSON.stringify(input.frontmatter, null, 2), "", "Post body (Markdown):", input.body);
  return lines.join("\n");
}

function isSuggestion(value: unknown): value is Suggestion {
  const v = value as Suggestion;
  return (
    !!v &&
    typeof v.description === "string" &&
    typeof v.summary === "string" &&
    Array.isArray(v.answers) &&
    Array.isArray(v.faq) &&
    Array.isArray(v.topics)
  );
}

export function parseClaudeOutput(stdout: string): Suggestion {
  let outer: { is_error?: boolean; result?: unknown; structured_output?: unknown };
  try {
    outer = JSON.parse(stdout);
  } catch {
    throw new Error("Claude Code returned output that isn't JSON");
  }
  if (outer?.is_error) throw new Error(`Claude Code reported an error: ${String(outer.result ?? "unknown error")}`);
  let value = outer?.structured_output;
  if (value === undefined && typeof outer?.result === "string") {
    try {
      value = JSON.parse(outer.result);
    } catch {
      throw new Error("Claude Code's answer wasn't the expected JSON");
    }
  }
  if (!isSuggestion(value)) throw new Error("Claude Code's answer was missing fields");
  return value;
}

export function runClaude(prompt: string, opts: { bin?: string; timeoutMs?: number } = {}): Promise<string> {
  const bin = opts.bin ?? process.env.STUDIO_CLAUDE_BIN ?? "claude";
  const args = [
    "-p",
    prompt,
    "--output-format",
    "json",
    "--json-schema",
    JSON.stringify(SUGGEST_SCHEMA),
    "--no-session-persistence",
    "--tools",
    "",
  ];
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: opts.timeoutMs ?? 180_000, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout);
      const e = err as NodeJS.ErrnoException & { killed?: boolean };
      if (e.code === "ENOENT") {
        return reject(new SuggestUnavailableError("Claude Code isn't installed: no `claude` command was found. Install it to use Suggest metadata."));
      }
      if (e.killed) return reject(new Error("Claude Code took too long and was stopped. Try again."));
      try {
        parseClaudeOutput(stdout); // surfaces Claude's own error message when there is one
      } catch (parsed) {
        if ((parsed as Error).message.startsWith("Claude Code reported")) return reject(parsed);
      }
      reject(new Error(`Claude Code failed: ${(stderr || stdout || e.message).trim().slice(0, 500)}`));
    });
  });
}

export function isClaudeAvailable(bin = process.env.STUDIO_CLAUDE_BIN ?? "claude"): Promise<boolean> {
  return new Promise((resolve) => execFile(bin, ["--version"], { timeout: 10_000 }, (err) => resolve(!err)));
}

export async function suggestMetadata(
  input: Parameters<typeof buildSuggestPrompt>[0],
  opts: { bin?: string; timeoutMs?: number } = {},
): Promise<Suggestion> {
  return parseClaudeOutput(await runClaude(buildSuggestPrompt(input), opts));
}
```

- [ ] **Step 5: Run the tests**

Run: `npm test --workspace studio`
Expected: PASS.

- [ ] **Step 6: Check the real output shape once**

This uses a very small amount of the author's Claude plan. Run:

```bash
claude -p 'Reply with {"ok": true}' --output-format json --json-schema '{"type":"object","properties":{"ok":{"type":"boolean"}},"required":["ok"]}' --no-session-persistence --tools ""
```

Expected: a JSON object. Note whether the answer is under `structured_output` or as a JSON string in `result`; `parseClaudeOutput` accepts both. If it is somewhere else, add that location to `parseClaudeOutput` and a test case for it.

- [ ] **Step 7: Add the API route**

`studio/app/api/suggest/route.ts`:

```ts
import { NextResponse } from "next/server";
import { getSchema } from "@semipress/cli/lib";
import { isClaudeAvailable, suggestMetadata } from "@/lib/suggest";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ available: await isClaudeAvailable() });
}

export async function POST(request: Request) {
  try {
    const { body, frontmatter, instructions } = (await request.json()) as {
      body: string;
      frontmatter: Record<string, unknown>;
      instructions?: string;
    };
    const fieldHelp = Object.fromEntries(getSchema().post.frontmatter.map((f) => [f.name, f.description ?? ""]));
    const suggestion = await suggestMetadata({ body: String(body ?? ""), frontmatter: frontmatter ?? {}, fieldHelp, instructions });
    return NextResponse.json({ suggestion });
  } catch (err) {
    return toErrorResponse(err);
  }
}
```

- [ ] **Step 8: Add the UI**

`studio/components/editor/suggestions.tsx`:

```tsx
"use client";

import { useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { api } from "@/lib/client";
import { INPUT } from "@/lib/ui";

function formatValue(value: unknown): ReactNode {
  if (Array.isArray(value)) {
    return (
      <ul className="list-disc pl-5">
        {value.map((item, i) => (
          <li key={i}>{typeof item === "object" && item ? `Q: ${(item as { q: string }).q} A: ${(item as { a: string }).a}` : String(item)}</li>
        ))}
      </ul>
    );
  }
  return String(value ?? "");
}

function SuggestionBox({ value, onUse }: { value: unknown; onUse: () => void }) {
  return (
    <div className="mt-2 flex items-start gap-3 rounded border border-accent/30 bg-accent/5 p-2 text-sm" data-testid="suggestion">
      <div className="flex-1">{formatValue(value)}</div>
      <button type="button" onClick={onUse} className="text-sm font-medium text-accent">
        Use
      </button>
    </div>
  );
}

export function useSuggestions({
  body,
  data,
  setData,
}: {
  body: string;
  data: Record<string, unknown>;
  setData: Dispatch<SetStateAction<Record<string, unknown>>>;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [instructions, setInstructions] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<Record<string, unknown> | null>(null);
  const [undo, setUndo] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    api<{ available: boolean }>("/api/suggest")
      .then((r) => setAvailable(r.available))
      .catch(() => setAvailable(false));
  }, []);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const r = await api<{ suggestion: Record<string, unknown> }>("/api/suggest", {
        method: "POST",
        body: JSON.stringify({ body, frontmatter: data, instructions }),
      });
      setSuggestion(r.suggestion);
      setUndo(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  }

  function applyOne(name: string) {
    if (!suggestion || !(name in suggestion)) return;
    const value = suggestion[name];
    setData((d) => ({ ...d, [name]: value }));
    setSuggestion((s) => {
      if (!s) return s;
      const rest = { ...s };
      delete rest[name];
      return Object.keys(rest).length ? rest : null;
    });
  }

  function applyAll() {
    if (!suggestion) return;
    setUndo(Object.fromEntries(Object.keys(suggestion).map((k) => [k, data[k]])));
    setData((d) => ({ ...d, ...suggestion }));
    setSuggestion(null);
  }

  function undoAll() {
    if (!undo) return;
    setData((d) => ({ ...d, ...undo }));
    setUndo(null);
  }

  const panel = (
    <div className="space-y-2 rounded border border-neutral-200 p-3">
      <label htmlFor="suggest-instructions" className="block text-sm font-medium">
        Instructions for this run (optional)
      </label>
      <input
        id="suggest-instructions"
        value={instructions}
        onChange={(e) => setInstructions(e.target.value)}
        placeholder="For example: make the description punchier"
        className={INPUT}
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={run}
          disabled={!available || running}
          title={available === false ? "Claude Code isn't installed or can't be run" : undefined}
          className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {running ? "Suggesting…" : "Suggest metadata"}
        </button>
        {suggestion && (
          <button type="button" onClick={applyAll} className="text-sm font-medium text-accent">
            Use all
          </button>
        )}
        {undo && (
          <button type="button" onClick={undoAll} className="text-sm text-muted underline">
            Undo
          </button>
        )}
      </div>
      {available === false && <p className="text-xs text-muted">Suggest metadata needs Claude Code installed and signed in on this machine.</p>}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );

  const renderAfterField = (name: string) =>
    suggestion && name in suggestion ? <SuggestionBox value={suggestion[name]} onUse={() => applyOne(name)} /> : null;

  return { panel, renderAfterField, clearUndo: () => setUndo(null) };
}
```

- [ ] **Step 9: Wire it into `PostEditor.tsx`**

Add the import:

```tsx
import { useSuggestions } from "./suggestions";
```

Directly after the `const setField = useCallback(...)` line, add:

```tsx
  const suggestions = useSuggestions({ body, data, setData });
  // Editing a field yourself ends the chance to undo "Use all".
  const editField = (name: string, value: unknown) => {
    suggestions.clearUndo();
    setField(name, value);
  };
```

In `save`, change `await load();` to:

```tsx
        await load();
        suggestions.clearUndo();
```

and add `suggestions` to its dependency array: `[loaded, folder, changes, body, load, suggestions]`.

Replace the `<DetailsForm ... />` element with:

```tsx
              <DetailsForm
                fields={fields}
                data={data}
                onChange={editField}
                seriesOptions={seriesOptions}
                top={suggestions.panel}
                renderAfterField={suggestions.renderAfterField}
              />
```

- [ ] **Step 10: Typecheck, test and commit**

Run: `npx tsc --noEmit -p studio && npm test --workspace studio`
Expected: PASS.

```bash
git add studio/lib/suggest.ts studio/app/api/suggest studio/components/editor/suggestions.tsx studio/components/editor/PostEditor.tsx studio/test/suggest.test.ts studio/test/fixtures/fake-claude.mjs
git commit -s -m "feat(studio): suggest metadata with headless Claude Code"
```

---

### Task 11: Git status, commit and push

**Files:**
- Create: `studio/lib/git.ts`, `studio/app/api/git/route.ts`, `studio/app/api/git/push/route.ts`, `studio/components/GitStatus.tsx`
- Modify: `studio/app/page.tsx`, `studio/components/editor/PostEditor.tsx` (the `<Header />` element)
- Test: `studio/test/git.test.ts`

**Interfaces:**
- Consumes: `StudioError`, `Header`.
- Produces:
  - `class GitError extends StudioError` (status 502)
  - `git(cwd: string, args: string[]): Promise<{ stdout: string; stderr: string }>`
  - `isRepo(cwd: string): Promise<boolean>`
  - `type GitStatus = { repo: false } | { repo: true; changedFiles: number; unpushed: number | null; branch: string }` (`unpushed: null` = no upstream)
  - `getStatus(cwd: string): Promise<GitStatus>`
  - `commitFiles(cwd: string, files: string[], message: string): Promise<{ committed: boolean; sha?: string }>`
  - `push(cwd: string): Promise<void>`
  - `GET /api/git` → `GitStatus`; `POST /api/git/push` → `{ ok: true }`
  - `<GitStatus />`, which refreshes on the browser event `studio:git-changed`

- [ ] **Step 1: Write the failing tests**

`studio/test/git.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { commitFiles, getStatus, git, push } from "../lib/git.ts";

async function repo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-git-"));
  await git(dir, ["init", "-q", "-b", "main"]);
  await git(dir, ["config", "user.name", "Test"]);
  await git(dir, ["config", "user.email", "test@example.com"]);
  await fs.writeFile(path.join(dir, "a.md"), "a\n");
  await git(dir, ["add", "."]);
  await git(dir, ["commit", "-q", "-m", "init"]);
  return dir;
}

test("a folder outside Git reports repo: false", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-nogit-"));
  assert.deepEqual(await getStatus(dir), { repo: false });
});

test("counts changed files; no upstream means unpushed is null", async () => {
  const dir = await repo();
  await fs.writeFile(path.join(dir, "a.md"), "changed\n");
  await fs.writeFile(path.join(dir, "b.md"), "new\n");
  const status = await getStatus(dir);
  assert.deepEqual(status, { repo: true, changedFiles: 2, unpushed: null, branch: "main" });
});

test("commits only the listed files and leaves other staged work staged", async () => {
  const dir = await repo();
  await fs.mkdir(path.join(dir, "posts", "x"), { recursive: true });
  await fs.writeFile(path.join(dir, "posts", "x", "post.md"), "post\n");
  await fs.writeFile(path.join(dir, "other.md"), "other\n");
  await git(dir, ["add", "other.md"]);
  const result = await commitFiles(dir, ["posts/x/post.md"], "Publish: x");
  assert.equal(result.committed, true);
  const { stdout: files } = await git(dir, ["show", "--name-only", "--format=", "HEAD"]);
  assert.equal(files.trim(), "posts/x/post.md");
  const { stdout: staged } = await git(dir, ["diff", "--cached", "--name-only"]);
  assert.equal(staged.trim(), "other.md");
  assert.deepEqual(await commitFiles(dir, ["posts/x/post.md"], "Publish: x"), { committed: false });
});

test("push works, and a remote that moved ahead gives a clear message", async () => {
  const remote = await fs.mkdtemp(path.join(os.tmpdir(), "studio-remote-"));
  await git(remote, ["init", "-q", "--bare", "-b", "main"]);
  const dir = await repo();
  await git(dir, ["remote", "add", "origin", remote]);
  await git(dir, ["push", "-q", "-u", "origin", "main"]);
  await fs.writeFile(path.join(dir, "a.md"), "local\n");
  await git(dir, ["commit", "-q", "-am", "local"]);
  assert.equal((await getStatus(dir) as { unpushed: number }).unpushed, 1);
  await push(dir);
  assert.equal((await getStatus(dir) as { unpushed: number }).unpushed, 0);

  const other = await fs.mkdtemp(path.join(os.tmpdir(), "studio-clone-"));
  await git(other, ["clone", "-q", remote, "."]);
  await git(other, ["config", "user.name", "Other"]);
  await git(other, ["config", "user.email", "other@example.com"]);
  await fs.writeFile(path.join(other, "c.md"), "c\n");
  await git(other, ["add", "."]);
  await git(other, ["commit", "-q", "-m", "other"]);
  await git(other, ["push", "-q"]);

  await fs.writeFile(path.join(dir, "a.md"), "again\n");
  await git(dir, ["commit", "-q", "-am", "again"]);
  await assert.rejects(push(dir), /pull first/);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --workspace studio`
Expected: FAIL (`../lib/git.ts` missing).

- [ ] **Step 3: Implement `studio/lib/git.ts`**

```ts
// Git for the content folder. The Studio commits after a publish and pushes
// when asked. It never pulls, merges or force-pushes.
import { execFile } from "node:child_process";
import { StudioError } from "./errors";

export class GitError extends StudioError {
  constructor(message: string) {
    super(message, 502);
  }
}

export function git(cwd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile("git", args, { cwd, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new GitError((stderr || err.message).trim()));
      else resolve({ stdout, stderr });
    });
  });
}

export async function isRepo(cwd: string): Promise<boolean> {
  try {
    return (await git(cwd, ["rev-parse", "--is-inside-work-tree"])).stdout.trim() === "true";
  } catch {
    return false;
  }
}

export type GitStatus = { repo: false } | { repo: true; changedFiles: number; unpushed: number | null; branch: string };

export async function getStatus(cwd: string): Promise<GitStatus> {
  if (!(await isRepo(cwd))) return { repo: false };
  const { stdout: porcelain } = await git(cwd, ["status", "--porcelain", "--untracked-files=all", "--", "."]);
  const { stdout: branch } = await git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]);
  let unpushed: number | null = null;
  try {
    unpushed = Number((await git(cwd, ["rev-list", "--count", "@{u}..HEAD"])).stdout.trim());
  } catch {
    unpushed = null; // no upstream branch
  }
  return { repo: true, changedFiles: porcelain.split("\n").filter(Boolean).length, unpushed, branch: branch.trim() };
}

// Commits exactly `files` (paths relative to cwd). The pathspec on
// `git commit` keeps anything else the author staged out of this commit.
export async function commitFiles(cwd: string, files: string[], message: string): Promise<{ committed: boolean; sha?: string }> {
  if (files.length === 0) return { committed: false };
  const { stdout } = await git(cwd, ["status", "--porcelain", "--untracked-files=all", "--", ...files]);
  if (!stdout.trim()) return { committed: false };
  await git(cwd, ["add", "--", ...files]);
  await git(cwd, ["commit", "-q", "-m", message, "--", ...files]);
  const { stdout: sha } = await git(cwd, ["rev-parse", "HEAD"]);
  return { committed: true, sha: sha.trim() };
}

export async function push(cwd: string): Promise<void> {
  try {
    await git(cwd, ["push"]);
  } catch (err) {
    const message = (err as Error).message;
    if (/rejected|fetch first|non-fast-forward/i.test(message)) {
      throw new GitError("The remote has changes you don't have; pull first (git pull), then push again.");
    }
    if (/no upstream|has no upstream/i.test(message)) {
      throw new GitError("This branch has no remote branch to push to.");
    }
    throw err;
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `npm test --workspace studio`
Expected: PASS.

- [ ] **Step 5: Add the routes and the header widget**

`studio/app/api/git/route.ts`:

```ts
import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { getStatus } from "@/lib/git";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getStatus(getContentDir()));
  } catch (err) {
    return toErrorResponse(err);
  }
}
```

`studio/app/api/git/push/route.ts`:

```ts
import { NextResponse } from "next/server";
import { getContentDir } from "@/lib/config";
import { push } from "@/lib/git";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await push(getContentDir());
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
```

`studio/components/GitStatus.tsx`:

```tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";

type Status = { repo: false } | { repo: true; changedFiles: number; unpushed: number | null; branch: string };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function GitStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [pushing, setPushing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(() => {
    api<Status>("/api/git").then(setStatus).catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10_000);
    window.addEventListener("studio:git-changed", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("studio:git-changed", refresh);
    };
  }, [refresh]);

  async function doPush() {
    setPushing(true);
    setMessage(null);
    try {
      await api("/api/git/push", { method: "POST" });
      setMessage("Pushed.");
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setPushing(false);
      refresh();
    }
  }

  if (!status) return null;
  if (!status.repo) return <span className="text-xs text-muted">Content folder isn&apos;t a Git repository</span>;

  const canPush = status.unpushed !== null && status.unpushed > 0;
  const pushTitle =
    status.unpushed === null ? "This branch has no remote branch to push to" : status.unpushed === 0 ? "Nothing to push" : undefined;

  return (
    <div className="flex items-center gap-2 text-xs text-muted">
      <span>{plural(status.changedFiles, "file")} not committed</span>
      <span>·</span>
      <span>{status.unpushed === null ? "no remote branch" : `${plural(status.unpushed, "commit")} not pushed`}</span>
      <button onClick={doPush} disabled={!canPush || pushing} title={pushTitle} className="rounded border px-2 py-1 text-ink disabled:opacity-40">
        {pushing ? "Pushing…" : "Push"}
      </button>
      {message && (
        <span role="status" className="max-w-xs truncate" title={message}>
          {message}
        </span>
      )}
    </div>
  );
}
```

In `studio/app/page.tsx`, add `import { GitStatus } from "@/components/GitStatus";` and change `<Header />` to:

```tsx
      <Header>
        <GitStatus />
      </Header>
```

In `studio/components/editor/PostEditor.tsx`, add `import { GitStatus } from "@/components/GitStatus";` and change `<Header />` to:

```tsx
      <Header>
        <GitStatus />
      </Header>
```

- [ ] **Step 6: Typecheck, test and commit**

Run: `npx tsc --noEmit -p studio && npm test --workspace studio`
Expected: PASS.

```bash
git add studio/lib/git.ts studio/app/api/git studio/components/GitStatus.tsx studio/app/page.tsx studio/components/editor/PostEditor.tsx studio/test/git.test.ts
git commit -s -m "feat(studio): show Git status, commit published files, push on request"
```

---

### Task 12: Publish flow

**Files:**
- Create: `studio/lib/publish-flow.ts`, `studio/lib/fake-publisher.ts`, `studio/app/api/publish/route.ts`, `studio/components/PublishButton.tsx`
- Modify: `studio/app/page.tsx`, `studio/components/editor/PostEditor.tsx` (the `<Header>` element)
- Test: `studio/test/publish-flow.test.ts`

**Interfaces:**
- Consumes: `publishContent`, `summarize`, `walkContent`, `PublishResult` (Tasks 1 and 3); `commitFiles`, `isRepo` (Task 11); `StudioError`; `GitStatus`, `Header`; `save` and `dirty` in `PostEditor`.
- Produces:
  - `type Publisher = (contentDir: string, opts: { dryRun: boolean }) => Promise<PublishResult>`
  - `fingerprintContent(dir: string): Promise<string>` (skips `.git`, `node_modules`, `drafts`)
  - `type CommitOutcome = { status: "committed"; sha: string; files: string[] } | { status: "nothing-to-commit" } | { status: "not-a-repo" } | { status: "failed"; message: string }`
  - `createPublishFlow(contentDir: string, publisher?: Publisher)` → `{ dryRun(): Promise<{ result: PublishResult; fingerprint: string }>; publish(fingerprint: string): Promise<{ result: PublishResult; commit: CommitOutcome } | { stale: true; dryRun: PublishResult; fingerprint: string }> }`
  - `syncedItems(result: PublishResult): PublishItem[]`, `commitMessage(items: PublishItem[]): string`
  - `fakePublish: Publisher` (every post would-sync / synced, used only when `STUDIO_FAKE_PUBLISH=1`)
  - `POST /api/publish` `{ mode: "dry-run" }` or `{ mode: "publish", fingerprint }`
  - `<PublishButton beforePublish?: () => Promise<boolean> />`

- [ ] **Step 1: Write the failing tests**

`studio/test/publish-flow.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PublishResult } from "@semipress/cli/lib";
import { commitMessage, createPublishFlow, fingerprintContent, syncedItems, type Publisher } from "../lib/publish-flow.ts";
import { git } from "../lib/git.ts";
import { StudioError } from "../lib/errors.ts";

async function contentRepo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-flow-"));
  await fs.mkdir(path.join(dir, "posts", "hello"), { recursive: true });
  await fs.writeFile(path.join(dir, "posts", "hello", "post.md"), "---\ntitle: Hello\nslug: hello\n---\n");
  await git(dir, ["init", "-q", "-b", "main"]);
  await git(dir, ["config", "user.name", "Test"]);
  await git(dir, ["config", "user.email", "test@example.com"]);
  await git(dir, ["add", "."]);
  await git(dir, ["commit", "-q", "-m", "init"]);
  return dir;
}

const result = (action: "would-sync" | "synced"): PublishResult => ({
  series: [],
  site: [],
  posts: [{ slug: "hello", action, sources: ["posts/hello/post.md"] }],
  pages: [],
  summary: { synced: action === "synced" ? 1 : 0, unchanged: 0, wouldSync: action === "would-sync" ? 1 : 0 },
});

const fake: Publisher = async (_dir, { dryRun }) => result(dryRun ? "would-sync" : "synced");

test("helpers pick synced items and name them in the message", () => {
  assert.deepEqual(syncedItems(result("synced")).map((i) => i.slug), ["hello"]);
  assert.equal(commitMessage(syncedItems(result("synced"))), "Publish: hello");
});

test("fingerprint changes when a content file changes, not when .git does", async () => {
  const dir = await contentRepo();
  const before = await fingerprintContent(dir);
  await fs.writeFile(path.join(dir, ".git", "scratch"), "x");
  assert.equal(await fingerprintContent(dir), before);
  await fs.appendFile(path.join(dir, "posts", "hello", "post.md"), "More.\n");
  assert.notEqual(await fingerprintContent(dir), before);
});

test("dry run, publish, then commit only the published sources", async () => {
  const dir = await contentRepo();
  await fs.appendFile(path.join(dir, "posts", "hello", "post.md"), "Edited.\n");
  await fs.writeFile(path.join(dir, "unrelated.md"), "leave me\n");
  const flow = createPublishFlow(dir, fake);
  const { result: dry, fingerprint } = await flow.dryRun();
  assert.equal(dry.summary.wouldSync, 1);
  const outcome = await flow.publish(fingerprint);
  assert.ok(!("stale" in outcome));
  assert.equal(outcome.commit.status, "committed");
  const { stdout } = await git(dir, ["log", "-1", "--name-only", "--format=%s"]);
  assert.equal(stdout.trim(), "Publish: hello\n\nposts/hello/post.md");
  const { stdout: untracked } = await git(dir, ["status", "--porcelain"]);
  assert.equal(untracked.trim(), "?? unrelated.md");
});

test("a change after the dry run returns a fresh dry run instead of publishing", async () => {
  const dir = await contentRepo();
  let realPublishes = 0;
  const counting: Publisher = async (d, opts) => {
    if (!opts.dryRun) realPublishes++;
    return fake(d, opts);
  };
  const flow = createPublishFlow(dir, counting);
  const { fingerprint } = await flow.dryRun();
  await fs.appendFile(path.join(dir, "posts", "hello", "post.md"), "Late edit.\n");
  const outcome = await flow.publish(fingerprint);
  assert.ok("stale" in outcome && outcome.stale);
  assert.equal(realPublishes, 0);
});

test("a folder outside Git publishes without committing", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-flow-nogit-"));
  const flow = createPublishFlow(dir, fake);
  const { fingerprint } = await flow.dryRun();
  const outcome = await flow.publish(fingerprint);
  assert.ok(!("stale" in outcome));
  assert.equal(outcome.commit.status, "not-a-repo");
});

test("only one publish runs at a time", async () => {
  const dir = await contentRepo();
  let release!: () => void;
  const slow: Publisher = (d, opts) => new Promise((resolve) => (release = () => resolve(fake(d, opts))));
  const flow = createPublishFlow(dir, slow);
  const first = flow.dryRun();
  await assert.rejects(createPublishFlow(dir, fake).dryRun(), (e: StudioError) => e.status === 409);
  release();
  await first;
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm test --workspace studio`
Expected: FAIL (`../lib/publish-flow.ts` missing).

- [ ] **Step 3: Implement**

`studio/lib/publish-flow.ts`:

```ts
// Dry run → review → publish → commit. One publish at a time; a content
// change between the dry run and the confirm forces a fresh dry run.
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { publishContent, type PublishItem, type PublishResult } from "@semipress/cli/lib";
import { commitFiles, isRepo } from "./git";
import { StudioError } from "./errors";

export type Publisher = (contentDir: string, opts: { dryRun: boolean }) => Promise<PublishResult>;

export type CommitOutcome =
  | { status: "committed"; sha: string; files: string[] }
  | { status: "nothing-to-commit" }
  | { status: "not-a-repo" }
  | { status: "failed"; message: string };

const SKIP = new Set([".git", "node_modules", "drafts"]);

export async function fingerprintContent(dir: string): Promise<string> {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  const lines: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const full = path.join(entry.parentPath, entry.name);
    const rel = path.relative(dir, full);
    if (rel.split(path.sep).some((part) => SKIP.has(part))) continue;
    const stat = await fs.stat(full);
    lines.push(`${rel}:${stat.size}:${stat.mtimeMs}`);
  }
  return createHash("sha256").update(lines.sort().join("\n")).digest("hex");
}

export function syncedItems(result: PublishResult): PublishItem[] {
  return [...result.series, ...result.site, ...result.posts, ...result.pages].filter((i) => i.action === "synced");
}

export function commitMessage(items: PublishItem[]): string {
  return `Publish: ${items.map((i) => i.slug).join(", ")}`;
}

async function commitPublished(contentDir: string, result: PublishResult): Promise<CommitOutcome> {
  const items = syncedItems(result);
  if (items.length === 0) return { status: "nothing-to-commit" };
  if (!(await isRepo(contentDir))) return { status: "not-a-repo" };
  const files = [...new Set(items.flatMap((i) => i.sources))];
  try {
    const r = await commitFiles(contentDir, files, commitMessage(items));
    return r.committed ? { status: "committed", sha: r.sha!, files } : { status: "nothing-to-commit" };
  } catch (err) {
    return { status: "failed", message: (err as Error).message };
  }
}

let busy = false;

async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  if (busy) throw new StudioError("A publish is already running", 409);
  busy = true;
  try {
    return await fn();
  } finally {
    busy = false;
  }
}

export function createPublishFlow(contentDir: string, publisher: Publisher = publishContent) {
  return {
    dryRun: () =>
      withLock(async () => ({
        result: await publisher(contentDir, { dryRun: true }),
        fingerprint: await fingerprintContent(contentDir),
      })),
    publish: (expectedFingerprint: string) =>
      withLock(async (): Promise<{ result: PublishResult; commit: CommitOutcome } | { stale: true; dryRun: PublishResult; fingerprint: string }> => {
        if ((await fingerprintContent(contentDir)) !== expectedFingerprint) {
          const dryRun = await publisher(contentDir, { dryRun: true });
          return { stale: true, dryRun, fingerprint: await fingerprintContent(contentDir) };
        }
        const result = await publisher(contentDir, { dryRun: false });
        return { result, commit: await commitPublished(contentDir, result) };
      }),
  };
}
```

`studio/lib/fake-publisher.ts`:

```ts
// Used only by the e2e tests (STUDIO_FAKE_PUBLISH=1): never touches a database.
import path from "node:path";
import { summarize, walkContent } from "@semipress/cli/lib";
import type { Publisher } from "./publish-flow";

export const fakePublish: Publisher = async (contentDir, { dryRun }) => {
  const { posts } = await walkContent(contentDir);
  const items = posts.map((file) => ({
    slug: path.basename(path.dirname(file)),
    action: dryRun ? ("would-sync" as const) : ("synced" as const),
    sources: [path.relative(contentDir, file)],
  }));
  return { series: [], site: [], posts: items, pages: [], summary: summarize(items) };
};
```

`studio/app/api/publish/route.ts`:

```ts
import { NextResponse } from "next/server";
import { publishContent } from "@semipress/cli/lib";
import { getContentDir } from "@/lib/config";
import { createPublishFlow } from "@/lib/publish-flow";
import { fakePublish } from "@/lib/fake-publisher";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as { mode?: string; fingerprint?: string };
    const publisher = process.env.STUDIO_FAKE_PUBLISH === "1" ? fakePublish : publishContent;
    const flow = createPublishFlow(getContentDir(), publisher);
    if (input.mode === "dry-run") return NextResponse.json(await flow.dryRun());
    if (input.mode === "publish" && typeof input.fingerprint === "string") {
      return NextResponse.json(await flow.publish(input.fingerprint));
    }
    return NextResponse.json({ error: { type: "usage", message: 'Expected mode "dry-run", or "publish" with a fingerprint' } }, { status: 400 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `npm test --workspace studio`
Expected: PASS.

- [ ] **Step 5: Add the Publish button and panel**

`studio/components/PublishButton.tsx`:

```tsx
"use client";

import { useState } from "react";
import { api } from "@/lib/client";

type Item = { slug: string; action: string; sources: string[] };
type Result = { series: Item[]; site: Item[]; posts: Item[]; pages: Item[]; summary: { synced: number; unchanged: number; wouldSync: number } };
type Commit = { status: "committed"; sha: string; files: string[] } | { status: "nothing-to-commit" } | { status: "not-a-repo" } | { status: "failed"; message: string };
type State =
  | { step: "closed" }
  | { step: "checking" }
  | { step: "review"; result: Result; fingerprint: string; stale?: boolean }
  | { step: "publishing"; count: number }
  | { step: "done"; result: Result; commit: Commit }
  | { step: "error"; message: string };

const GROUPS = [
  ["series", "Series"],
  ["site", "Site settings"],
  ["posts", "Posts"],
  ["pages", "Pages"],
] as const;

function livePath(group: (typeof GROUPS)[number][0], slug: string): string {
  if (group === "posts") return `/p/${slug}`;
  if (group === "series") return `/series/${slug}`;
  if (group === "pages") return `/${slug}`;
  return "site-wide";
}

function ItemList({ result, action }: { result: Result; action: string }) {
  return (
    <div className="space-y-3">
      {GROUPS.map(([key, label]) => {
        const items = result[key].filter((i) => i.action === action);
        if (!items.length) return null;
        return (
          <div key={key}>
            <h3 className="text-xs font-medium uppercase text-muted">{label}</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {items.map((i) => (
                <li key={i.slug}>
                  <span className="font-medium">{i.slug}</span> <span className="text-muted">{livePath(key, i.slug)}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function commitText(commit: Commit): string {
  switch (commit.status) {
    case "committed":
      return `Committed ${commit.files.length} file(s) to the content repo (${commit.sha.slice(0, 7)}). Not pushed yet.`;
    case "nothing-to-commit":
      return "Nothing new to commit.";
    case "not-a-repo":
      return "The content folder isn't a Git repository, so nothing was committed.";
    case "failed":
      return `Published, but the commit failed: ${commit.message}`;
  }
}

export function PublishButton({ beforePublish }: { beforePublish?: () => Promise<boolean> }) {
  const [state, setState] = useState<State>({ step: "closed" });

  async function start() {
    if (beforePublish && !(await beforePublish())) return;
    setState({ step: "checking" });
    try {
      const r = await api<{ result: Result; fingerprint: string }>("/api/publish", { method: "POST", body: JSON.stringify({ mode: "dry-run" }) });
      setState({ step: "review", ...r });
    } catch (err) {
      setState({ step: "error", message: (err as Error).message });
    }
  }

  async function confirm(fingerprint: string, count: number) {
    setState({ step: "publishing", count });
    try {
      const r = await api<{ result: Result; commit: Commit } | { stale: true; dryRun: Result; fingerprint: string }>("/api/publish", {
        method: "POST",
        body: JSON.stringify({ mode: "publish", fingerprint }),
      });
      if ("stale" in r) {
        setState({ step: "review", result: r.dryRun, fingerprint: r.fingerprint, stale: true });
      } else {
        setState({ step: "done", result: r.result, commit: r.commit });
        window.dispatchEvent(new Event("studio:git-changed"));
      }
    } catch (err) {
      setState({ step: "error", message: (err as Error).message });
    }
  }

  const close = () => setState({ step: "closed" });

  return (
    <>
      <button onClick={start} className="rounded bg-accent px-4 py-1.5 text-sm font-medium text-white">
        Publish
      </button>
      {state.step !== "closed" && (
        <div className="fixed inset-0 z-30 flex items-start justify-center bg-black/30 pt-24" role="dialog" aria-label="Publish">
          <div className="w-full max-w-lg space-y-4 rounded-lg bg-paper p-6 shadow-xl">
            <h2 className="font-serif text-xl font-semibold">Publish</h2>
            {state.step === "checking" && <p className="text-sm">Checking what changed…</p>}
            {state.step === "review" &&
              (state.result.summary.wouldSync === 0 ? (
                <p className="text-sm">Nothing to publish. Everything matches the live site.</p>
              ) : (
                <>
                  {state.stale && <p className="text-sm text-amber-800">Files changed since the last check, so here is the updated list.</p>}
                  <p className="text-sm">These will be published:</p>
                  <ItemList result={state.result} action="would-sync" />
                  {state.result.summary.unchanged > 0 && <p className="text-xs text-muted">{state.result.summary.unchanged} unchanged</p>}
                </>
              ))}
            {state.step === "publishing" && (
              <p className="text-sm">Publishing {state.count} item(s)… Rendering diagrams can take a few seconds each.</p>
            )}
            {state.step === "done" && (
              <>
                <p className="text-sm font-medium">Published</p>
                <ItemList result={state.result} action="synced" />
                <p className="text-sm">{commitText(state.commit)}</p>
                <p className="text-xs text-muted">The live site picks up these changes within about 5 minutes.</p>
              </>
            )}
            {state.step === "error" && (
              <p role="alert" className="text-sm text-red-700">
                {state.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={close} className="rounded px-4 py-2 text-sm">
                {state.step === "done" ? "Close" : "Cancel"}
              </button>
              {state.step === "review" && state.result.summary.wouldSync > 0 && (
                <button
                  onClick={() => confirm(state.fingerprint, state.result.summary.wouldSync)}
                  className="rounded bg-accent px-4 py-2 text-sm font-medium text-white"
                >
                  Publish {state.result.summary.wouldSync} {state.result.summary.wouldSync === 1 ? "item" : "items"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
```

In `studio/app/page.tsx`, add `import { PublishButton } from "@/components/PublishButton";` and change the header to:

```tsx
      <Header>
        <GitStatus />
        <PublishButton />
      </Header>
```

In `studio/components/editor/PostEditor.tsx`, add `import { PublishButton } from "@/components/PublishButton";` and change the header to:

```tsx
      <Header>
        <GitStatus />
        <PublishButton
          beforePublish={
            dirty
              ? async () => window.confirm("This post has unsaved changes. Save them and continue to publish?") && (await save())
              : undefined
          }
        />
      </Header>
```

- [ ] **Step 6: Typecheck, test and commit**

Run: `npx tsc --noEmit -p studio && npm test --workspace studio`
Expected: PASS.

```bash
git add studio/lib/publish-flow.ts studio/lib/fake-publisher.ts studio/app/api/publish studio/components/PublishButton.tsx studio/app/page.tsx studio/components/editor/PostEditor.tsx studio/test/publish-flow.test.ts
git commit -s -m "feat(studio): publish with a dry-run review, then commit the published files"
```

---

### Task 13: End-to-end tests

**Files:**
- Create: `studio/playwright.config.ts`, `studio/e2e/paths.mjs`, `studio/e2e/reset-content.mjs`, `studio/e2e/studio.spec.ts`
- Create: `studio/e2e/fixtures/content/site.yml`, `studio/e2e/fixtures/content/series/demo.yml`, `studio/e2e/fixtures/content/posts/hello-world/post.md`, `studio/e2e/fixtures/content/diagrams/demo/box.svg`

**Interfaces:**
- Consumes: everything above; `STUDIO_FAKE_PUBLISH`, `STUDIO_CLAUDE_BIN`, `STUDIO_CONTENT_DIR`, `STUDIO_TOKEN`.

- [ ] **Step 1: Create the fixture content**

`studio/e2e/fixtures/content/site.yml`:

```yaml
site_title: Test Publication
hero:
  headline: Testing the Studio
  subheadline: Fixture content
nav:
  - label: About
    href: /about
bio: A fixture publication.
```

`studio/e2e/fixtures/content/series/demo.yml`:

```yaml
slug: demo
title: Demo Series
```

`studio/e2e/fixtures/content/posts/hello-world/post.md`:

```markdown
---
# Comments in frontmatter must survive saves.
title: Hello, world
slug: hello-world
status: draft
topics: [testing, fixtures]
answers:
- What is a fixture?
---

Intro paragraph.

:::prompt{title="A prompt"}
Ask something.
:::

::diagram{src="diagrams/demo/box.svg" alt="A box" caption="A box diagram"}
```

`studio/e2e/fixtures/content/diagrams/demo/box.svg`:

```xml
<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200"><rect x="20" y="20" width="360" height="160" rx="8" fill="#fbeedb" stroke="#1f1f1f" stroke-width="2"/></svg>
```

- [ ] **Step 2: Create the harness**

`studio/e2e/paths.mjs`:

```js
import os from "node:os";
import path from "node:path";

// A fixed path, so the config, the reset script and the tests agree.
export const CONTENT_DIR = path.join(os.tmpdir(), "semipress-studio-e2e", "content");
export const TOKEN = "e2e-token";
```

`studio/e2e/reset-content.mjs`:

```js
// Copies the fixture content to a fresh Git repository before the server starts.
import { chmodSync, cpSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONTENT_DIR } from "./paths.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
rmSync(path.dirname(CONTENT_DIR), { recursive: true, force: true });
mkdirSync(path.dirname(CONTENT_DIR), { recursive: true });
cpSync(path.join(here, "fixtures", "content"), CONTENT_DIR, { recursive: true });
chmodSync(path.join(here, "..", "test", "fixtures", "fake-claude.mjs"), 0o755);

const git = (...args) => execFileSync("git", args, { cwd: CONTENT_DIR, stdio: "ignore" });
git("init", "-q", "-b", "main");
git("config", "user.name", "Studio E2E");
git("config", "user.email", "e2e@example.com");
git("add", ".");
git("commit", "-q", "-m", "Fixture content");
```

`studio/playwright.config.ts`:

```ts
import path from "node:path";
import { defineConfig } from "@playwright/test";
import { CONTENT_DIR, TOKEN } from "./e2e/paths.mjs";

const PORT = 4100;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  webServer: {
    command: `node e2e/reset-content.mjs && next dev -H 127.0.0.1 -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      STUDIO_CONTENT_DIR: CONTENT_DIR,
      STUDIO_TOKEN: TOKEN,
      STUDIO_FAKE_PUBLISH: "1", // never publish to a real database from tests
      STUDIO_CLAUDE_BIN: path.resolve("test/fixtures/fake-claude.mjs"),
    },
  },
});
```

- [ ] **Step 3: Write the tests**

`studio/e2e/studio.spec.ts`:

```ts
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { CONTENT_DIR, TOKEN } from "./paths.mjs";

test.describe.configure({ mode: "serial" });

const POST = path.join(CONTENT_DIR, "posts", "hello-world", "post.md");
const signIn = (page: Page) => page.goto(`/?token=${TOKEN}`);

test("refuses requests without the Studio token", async ({ request }) => {
  const response = await request.get("/", { maxRedirects: 0 });
  expect(response.status()).toBe(403);
});

test("lists posts", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("link", { name: "Hello, world" })).toBeVisible();
});

test("creates a post", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "New post" }).click();
  await page.getByLabel("Title").fill("Second post");
  await expect(page.getByLabel("Slug")).toHaveValue("second-post");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/\/posts\/second-post$/);
  const raw = await fs.readFile(path.join(CONTENT_DIR, "posts", "second-post", "post.md"), "utf8");
  expect(raw).toContain("status: draft");
});

test("edits, previews and saves without touching other lines", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/hello-world");
  const bodyBox = page.getByLabel("Post body (Markdown)");
  await bodyBox.fill(`${await bodyBox.inputValue()}\nAdded line.\n`);
  await expect(page.getByLabel("Preview")).toContainText("Added line.");
  await expect(page.getByLabel("Preview").locator("img")).toHaveAttribute("src", /\/api\/diagram\?src=/);
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByLabel("Subtitle").fill("A subtitle");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("● Unsaved")).toBeHidden();
  const raw = await fs.readFile(POST, "utf8");
  expect(raw).toContain("subtitle: A subtitle");
  expect(raw).toContain("# Comments in frontmatter must survive saves.");
  expect(raw).toContain("topics: [testing, fixtures]");
  expect(raw).toContain("- What is a fixture?");
  expect(raw).toContain("Added line.");
});

test("warns when the file changes outside the Studio", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/hello-world");
  await expect(page.getByLabel("Post body (Markdown)")).toBeVisible();
  await fs.appendFile(POST, "\nExternal edit.\n");
  await expect(page.getByText("This file changed outside the Studio")).toBeVisible({ timeout: 10_000 });
});

test("suggests metadata; Use all fills fields and Undo restores them", async ({ page }) => {
  await signIn(page);
  await page.goto("/posts/hello-world");
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByRole("button", { name: "Suggest metadata" }).click();
  await expect(page.getByText("A fake description.")).toBeVisible();
  await page.getByRole("button", { name: "Use all" }).click();
  await expect(page.getByLabel("Search description")).toHaveValue("A fake description.");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByLabel("Search description")).toHaveValue("");
});

test("publishes after a dry run and commits the published files", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Publish" });
  await expect(dialog).toContainText("hello-world");
  await dialog.getByRole("button", { name: /^Publish \d+ items?$/ }).click();
  await expect(dialog).toContainText("Published");
  await expect(dialog).toContainText("Committed");
  const subject = execFileSync("git", ["log", "-1", "--format=%s"], { cwd: CONTENT_DIR }).toString().trim();
  expect(subject).toMatch(/^Publish: /);
});
```

- [ ] **Step 4: Run them**

Run: `npx playwright install chromium` (once), then `npm run test:e2e --workspace studio`
Expected: 7 passed.

- [ ] **Step 5: Commit**

```bash
git add studio/playwright.config.ts studio/e2e
git commit -s -m "test(studio): end-to-end tests with a fake publisher and fake Claude"
```

---

### Task 14: Documentation

**Files:**
- Modify: `documentation.md`, `README.md`, `roadmap.md`, `.claude/skills/semipress-cli/SKILL.md`

- [ ] **Step 1: Document the Studio**

In `documentation.md`, add a section after "The `semi` CLI":

````markdown
## The Studio

A local app for writing and publishing posts without editing Markdown or
frontmatter by hand. Start it from the repo root:

```bash
npm run semi -- studio --content-dir ~/my-publication
```

It opens your browser at a link with a one-time token. The Studio runs only
on your machine (`127.0.0.1`), and only that link can use it.

- **Posts:** every post with its status and series. **New post** creates
  `posts/<slug>/post.md` as a draft.
- **Editor:** **Details** is a form for the frontmatter, built from
  `semi schema`; **Write** is the Markdown body; the preview uses the site's
  styles and shows diagrams as they'll be published. **Save** changes only the
  lines you edited. If the file changes elsewhere (another editor, Claude
  Code), the Studio warns you and won't overwrite it without asking.
- **Suggest metadata:** drafts the search description, summary, questions it
  answers, FAQ and topics with Claude Code on your machine, using your own
  Claude plan. Needs Claude Code installed and signed in.
- **Publish:** shows what will change (a dry run), publishes after you
  confirm, then commits the published files in your content folder. **Push**
  sends those commits to your remote; the Studio never pulls or force-pushes.

Slice 1 edits posts only. Edit pages, series and `site.yml` in a text editor
or with Claude Code; Publish still publishes them. Design and plan:
`docs/specs/2026-12-05-studio-slice-1-design.md`.

Tests: `npm test --workspace studio` (unit) and
`npm run test:e2e --workspace studio` (Playwright, with a fake publisher and a
fake `claude`, never a real database).
````

- [ ] **Step 2: Update the README**

In `README.md`, after Getting started step 6, add:

````markdown
**7. Write in the Studio.**

```bash
npm run semi -- studio --content-dir ~/my-publication
```

A local editor for posts: a form for the details, a Markdown body with a live
preview, and a Publish button. See
[`documentation.md`](documentation.md#the-studio).
````

In the Status section, change "Not built yet: the Studio, readers/comments," to "Built: the Studio's first slice (posts). Not built yet: the rest of the Studio, readers/comments,".

- [ ] **Step 3: Update the roadmap and the skill**

In `roadmap.md`'s "Studio (Phase 4)" section, change "is specced in" to "is built, per".

In `.claude/skills/semipress-cli/SKILL.md`, add under "Commands":

````markdown
### `semi studio --content-dir <path> [--port <number>] [--no-open]`

Starts the local Studio (a browser editor for posts) and prints a link with a
one-time token. It runs until stopped with Ctrl+C. It's for the author to
use; as an agent, edit files and run `semi publish` instead.
````

- [ ] **Step 4: Commit**

```bash
git add documentation.md README.md roadmap.md .claude/skills/semipress-cli/SKILL.md
git commit -s -m "docs: document the Studio"
```

---

## Self-review notes

- Spec coverage: architecture (Tasks 1, 3, 4), post list and New post (5, 8), Details form with labels and hints (2, 9), Write and preview (7, 9), Suggest metadata with instructions, Use, Use all and Undo (10), saving rules (6, 9), publish, commit and push (11, 12), errors (4, 5, 6, 10, 11, 12), security (4), testing (all tasks, 13).
- The spec was updated alongside this plan for three details: diagram previews are the rendered PNG (Task 7); Suggest metadata checks only that `claude` can run, so a signed-out Claude Code shows its error on the first run (Task 10); and the publish result lists site paths, not full links, because `site.yml` has no site URL field yet (Task 12).
