import fs from "node:fs/promises";
import path from "node:path";
import { loadDirectiveRuntime, parseBody, renderHtml } from "@semipress/cli/lib";

type Node = { type: string; name?: string; attributes?: Record<string, string>; children?: Node[] };

function collectDiagramSrcs(node: Node, out: string[] = []): string[] {
  if (node.type === "leafDirective" && node.name === "diagram" && node.attributes?.src) out.push(node.attributes.src);
  for (const child of node.children ?? []) collectDiagramSrcs(child, out);
  return out;
}

// `version` (the file's modified time) changes the address whenever the file
// changes, so the preview fetches the new image instead of keeping the old.
export function diagramPreviewUrl(src: string, version?: number): string {
  return `/api/diagram?src=${encodeURIComponent(src)}${version ? `&v=${Math.round(version)}` : ""}`;
}

// The same renderer the sync uses, with diagram images served by the Studio.
// With a content folder, each image address carries its file's modified time.
export async function renderPreview(body: string, contentDir?: string): Promise<string> {
  const tree = parseBody(body);
  const srcs = collectDiagramSrcs(tree as unknown as Node);
  const versions = await Promise.all(
    srcs.map((src) =>
      contentDir && !src.split("/").includes("..")
        ? fs.stat(path.join(contentDir, src)).then((s) => s.mtimeMs, () => undefined)
        : undefined,
    ),
  );
  const urls = new Map(srcs.map((src, i) => [src, diagramPreviewUrl(src, versions[i])]));
  return renderHtml(tree, urls, new Map(), contentDir ? await loadDirectiveRuntime(contentDir) : undefined);
}
