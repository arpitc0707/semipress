import { defineWebExtension } from "@semipress/extension-api";
import type { HelloSettings } from "./index.ts";

type SupabaseLike = {
  from(table: string): { select(columns: string): { order(column: string): PromiseLike<{ data: unknown[] | null }> } };
};

export default defineWebExtension<HelloSettings>({
  api: {
    greeting: { GET: (_request, ctx) => Response.json({ greeting: ctx.settings.greeting }) },
  },
  pages: {
    notes: {
      metadata: () => ({ title: "Notes" }),
      async render(ctx) {
        const { data } = await (ctx.supabase as SupabaseLike).from("ext_hello_note").select("slug, body").order("slug");
        const notes = (data ?? []) as { slug: string; body: string }[];
        return (
          <main className="mx-auto max-w-2xl px-4 py-12">
            <h1 className="font-serif text-3xl">{ctx.settings.greeting}: notes</h1>
            <ul className="mt-6 space-y-2">
              {notes.map((n) => (
                <li key={n.slug}>
                  <strong>{n.slug}</strong>: {n.body}
                </li>
              ))}
            </ul>
          </main>
        );
      },
    },
  },
});
