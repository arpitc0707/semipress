import { parse } from "node-html-parser";

export function computeReadingTime(html: string): number {
  const root = parse(html);
  const text = root.textContent ?? "";
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(wordCount / 200));
}
