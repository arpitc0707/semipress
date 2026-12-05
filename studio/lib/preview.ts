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
