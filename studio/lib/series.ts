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
