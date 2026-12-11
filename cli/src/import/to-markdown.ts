// cli/src/import/to-markdown.ts
// An article's HTML as Markdown. Formatting only: the words are never changed.
import { unified } from "unified";
import rehypeParse from "rehype-parse";
import rehypeRemark from "rehype-remark";
import remarkGfm from "remark-gfm";
import remarkStringify from "remark-stringify";
import { visit } from "unist-util-visit";

/** Called for each image address; returns the address to write in the Markdown. */
export type ImageHandler = (url: string, alt: string) => Promise<string>;

export async function htmlToMarkdown(html: string, onImage?: ImageHandler): Promise<string> {
  const processor = unified()
    .use(rehypeParse, { fragment: true })
    .use(rehypeRemark)
    .use(remarkGfm)
    .use(remarkStringify, { bullet: "-", emphasis: "*", strong: "*", fences: true, rule: "-", listItemIndent: "one" });
  const mdast: any = await processor.run(processor.parse(html));
  if (onImage) {
    const images: any[] = [];
    visit(mdast, "image", (node: any) => void images.push(node));
    for (const node of images) node.url = await onImage(node.url, node.alt ?? "");
  }
  return String(processor.stringify(mdast)).trim() + "\n";
}
