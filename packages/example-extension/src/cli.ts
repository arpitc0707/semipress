import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { defineCliExtension, escapeHtml, widgetHtml, type SyncItem } from "@semipress/extension-api";
import type { HelloSettings } from "./index.ts";

const NOTE = /^[a-z0-9-]+\.md$/;

export default defineCliExtension<HelloSettings>({
  // Each <slug>.md at the top of the folder becomes a row in ext_hello_note.
  async sync(ctx) {
    const items: SyncItem[] = [];
    const seen = new Set<string>();
    for (const file of ctx.files) {
      if (!NOTE.test(file)) {
        ctx.warn(`Skipped ${file}: notes are <slug>.md files at the top of the folder.`, file);
        continue;
      }
      const slug = file.slice(0, -3);
      seen.add(slug);
      const body = await fs.readFile(path.join(ctx.folder, file), "utf8");
      const hash = createHash("sha256").update(body).digest("hex");
      const [row] = await ctx.sql`select content_hash from ext_hello_note where slug = ${slug}`;
      if (row?.content_hash === hash) {
        items.push({ slug, action: "unchanged", sources: [file] });
        continue;
      }
      if (!ctx.dryRun) {
        await ctx.sql`
          insert into ext_hello_note (slug, body, content_hash) values (${slug}, ${body}, ${hash})
          on conflict (slug) do update set body = excluded.body, content_hash = excluded.content_hash, updated_at = now()
        `;
      }
      items.push({ slug, action: ctx.dryRun ? "would-sync" : "synced", sources: [file] });
    }
    const rows: { slug: string }[] = await ctx.sql`select slug from ext_hello_note order by slug`;
    for (const { slug } of rows) {
      if (seen.has(slug)) continue;
      if (!ctx.dryRun) await ctx.sql`delete from ext_hello_note where slug = ${slug}`;
      items.push({ slug, action: ctx.dryRun ? "would-remove" : "removed", sources: [] });
    }
    return items;
  },
  directives: {
    greet: {
      kind: "leaf",
      html(node, ctx) {
        const name = node.attributes.name || "reader";
        const fallback = `<p class="hello-greet">${escapeHtml(ctx.settings.greeting)}, ${escapeHtml(name)}!</p>`;
        return widgetHtml("hello", "greet", { greeting: ctx.settings.greeting, name }, fallback);
      },
      email: (node, ctx) => `${ctx.settings.greeting}, ${node.attributes.name || "reader"}!`,
      check: (node) => (node.attributes.name ? undefined : '::greet has no name, so it greets "reader".'),
    },
  },
});
