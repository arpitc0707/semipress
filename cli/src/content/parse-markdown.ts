import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkDirective from "remark-directive";
import type { Root } from "mdast";

export function parseBody(markdown: string): Root {
  const processor = unified().use(remarkParse).use(remarkGfm).use(remarkDirective);
  return processor.parse(markdown) as Root;
}
