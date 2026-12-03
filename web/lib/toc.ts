import { parse } from "node-html-parser";

export type TocItem = { id: string; text: string; level: 2 | 3 };

export function extractToc(html: string): TocItem[] {
  const root = parse(html);
  const headings = root.querySelectorAll("h2, h3");
  const items: TocItem[] = [];
  for (const el of headings) {
    const id = el.getAttribute("id");
    const text = el.textContent?.trim() ?? "";
    if (!id || !text) continue;
    items.push({ id, text, level: el.tagName === "H2" ? 2 : 3 });
  }
  return items;
}
