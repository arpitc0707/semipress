// cli/src/content/render-email.ts
// The email version of a post, for pasting into a newsletter provider's
// editor (Substack's, for example). Those editors keep only plain semantic
// HTML, so directives are rewritten into ordinary Markdown nodes and raw HTML
// is dropped: nothing but headings, paragraphs, lists, emphasis, links, code,
// quotes, rules and images reaches the output.
import { unified } from "unified";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import type { Root, RootContent } from "mdast";
import { parseBody } from "./parse-markdown.js";
import { extensionEmailMarkdown, type DirectiveRuntime } from "../extensions/directives.js";

export type EmailDiagram = { src: string; alt: string; caption: string };

export type EmailOptions = {
  mode: "teaser" | "full";
  body: string; // the post's Markdown body
  summary: string; // teaser text (Markdown); may be empty
  diagram: string | null; // teaser: the diagram src to show, or none
  postUrl: string; // absolute URL of the post on the site
  siteUrl: string; // absolute site URL, for relative links
  siteTitle: string;
  diagramUrl: (src: string) => string; // public PNG URL of a diagram
  directives?: DirectiveRuntime; // extension directives' Markdown fallbacks
};

const attr = (node: any, name: string): string => String(node.attributes?.[name] ?? "");

// The diagrams a post uses, in order, without duplicates.
export function listDiagrams(body: string): EmailDiagram[] {
  const out: EmailDiagram[] = [];
  const walk = (nodes: any[]) => {
    for (const node of nodes) {
      if (node.type === "leafDirective" && node.name === "diagram") {
        const src = attr(node, "src");
        if (src && !out.some((d) => d.src === src)) out.push({ src, alt: attr(node, "alt"), caption: attr(node, "caption") });
      }
      if (node.children) walk(node.children);
    }
  };
  walk(parseBody(body).children);
  return out;
}

// A diagram becomes <figure><img><figcaption></figure>, centred like the
// site's figure.diagram. Substack's editor turns a pasted figure with a
// figcaption into its own captioned image (centred caption); the inline
// text-align is a fallback for editors that keep the elements but drop the
// layout. Keep this in step with the site's diagram styles (web/app/globals.css).
const CENTER = { style: "text-align:center" };
function diagramNodes(d: EmailDiagram, url: string): RootContent[] {
  const children: any[] = [{ type: "image", url, alt: d.alt }];
  if (d.caption) children.push({ type: "emphasis", data: { hName: "figcaption", hProperties: CENTER }, children: [{ type: "emphasis", children: [{ type: "text", value: d.caption }] }] });
  return [{ type: "paragraph", data: { hName: "figure", hProperties: CENTER }, children } as any];
}

const linkParagraph = (text: string, url: string): RootContent => ({
  type: "paragraph",
  children: [{ type: "link", url, children: [{ type: "text", value: text }] }],
});

// Substack's editor has no tables, so a table becomes a bulleted list: one
// item per row, its first cell in bold, then the other cells. With three or
// more columns each later cell is labelled with its header ("Header: value").
// The header row itself isn't repeated as an item.
function tableToList(table: any): RootContent {
  const rows: any[] = table.children ?? [];
  const header = (rows[0]?.children ?? []).map((cell: any) => cell.children ?? []);
  const plain = (nodes: any[]): string => nodes.map((n) => n.value ?? plain(n.children ?? [])).join("").trim();
  const items = rows.slice(1).map((row: any) => {
    const cells: any[][] = (row.children ?? []).map((cell: any) => cell.children ?? []);
    const filled = (i: number) => cells[i] && plain(cells[i]) !== "";
    const parts: any[] = [];
    if (filled(0)) parts.push({ type: "strong", children: cells[0] });
    const rest = cells.map((_, i) => i).filter((i) => i > 0 && filled(i));
    rest.forEach((i, n) => {
      parts.push({ type: "text", value: n === 0 ? (parts.length ? ": " : "") : "; " });
      if (cells.length > 2 && header[i] && plain(header[i])) parts.push(...header[i], { type: "text", value: ": " });
      parts.push(...cells[i]);
    });
    return { type: "listItem", spread: false, children: [{ type: "paragraph", children: parts }] };
  });
  return { type: "list", ordered: false, spread: false, children: items } as RootContent;
}

// Rewrites a list of nodes for email: prompts become quotes, diagrams become
// images with captions, tables become lists, other directives and raw HTML
// are dropped, and relative URLs become absolute. An extension's fallback
// Markdown is rewritten too; past MAX_FALLBACK_DEPTH nested fallbacks the
// directive is dropped, so fallbacks that keep producing directives can't loop.
const MAX_FALLBACK_DEPTH = 5;

function toEmailNodes(nodes: any[], opts: EmailOptions, depth = 0): any[] {
  const out: any[] = [];
  for (const node of nodes) {
    if (node.type === "containerDirective" && node.name === "prompt") {
      const title = attr(node, "title");
      const children = toEmailNodes(node.children ?? [], opts, depth);
      out.push({
        type: "blockquote",
        children: title ? [{ type: "paragraph", children: [{ type: "strong", children: [{ type: "text", value: title }] }] }, ...children] : children,
      });
      continue;
    }
    if (node.type === "leafDirective" && node.name === "diagram") {
      const d = { src: attr(node, "src"), alt: attr(node, "alt"), caption: attr(node, "caption") };
      if (d.src) out.push(...diagramNodes(d, opts.diagramUrl(d.src)));
      continue;
    }
    if (opts.directives) {
      if (depth >= MAX_FALLBACK_DEPTH && opts.directives.enabled.has(node.name) && /Directive$/.test(node.type)) continue;
      const markdown = extensionEmailMarkdown(node, opts.directives);
      if (markdown !== undefined) {
        if (markdown) out.push(...toEmailNodes(parseBody(markdown).children, opts, depth + 1));
        continue;
      }
    }
    if (node.type === "containerDirective" || node.type === "leafDirective" || node.type === "textDirective") continue;
    if (node.type === "html") continue;
    if (node.type === "table") {
      out.push(...toEmailNodes([tableToList(node)], opts, depth));
      continue;
    }
    const copy = { ...node };
    if ((copy.type === "link" || copy.type === "image") && typeof copy.url === "string") copy.url = absolute(copy.url, opts.siteUrl);
    if (copy.children) copy.children = toEmailNodes(copy.children, opts, depth);
    out.push(copy);
  }
  return out;
}

function absolute(url: string, siteUrl: string): string {
  if (url.startsWith("/") && !url.startsWith("//")) return siteUrl.replace(/\/$/, "") + url;
  return url;
}

export function renderEmailHtml(opts: EmailOptions): string {
  let children: RootContent[];
  if (opts.mode === "full") {
    children = [...toEmailNodes(parseBody(opts.body).children, opts), linkParagraph(`Read this on ${opts.siteTitle || "the site"}`, opts.postUrl)];
  } else {
    children = toEmailNodes(parseBody(opts.summary).children, opts);
    const diagram = opts.diagram ? listDiagrams(opts.body).find((d) => d.src === opts.diagram) : undefined;
    if (diagram) children.push(...diagramNodes(diagram, opts.diagramUrl(diagram.src)));
    children.push(linkParagraph("Read the full post →", opts.postUrl));
  }
  const tree: Root = { type: "root", children };
  const hast = unified().use(remarkRehype).runSync(tree);
  return unified().use(rehypeStringify).stringify(hast as any);
}

