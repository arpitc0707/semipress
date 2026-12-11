import fs from "node:fs/promises";
import path from "node:path";
import { collectLocalImages, loadDirectiveRuntime, parseBody, renderHtml, rewriteImageUrls } from "@semipress/cli/lib";
import { postImagePreviewUrl, resolvePostImage } from "./post-images";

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
export async function renderPreview(body: string, contentDir?: string, folder?: string): Promise<string> {
  const tree = parseBody(body);
  if (folder && contentDir) {
    // Images stored next to the post, served by the Studio until they're published.
    const urls = new Map<string, string>();
    for (const { url } of collectLocalImages(tree)) {
      if (urls.has(url)) continue;
      let version: number | undefined;
      try {
        version = (await fs.stat(resolvePostImage(contentDir, folder, url).abs)).mtimeMs;
      } catch {
        /* missing or not allowed: the address still shows the Studio's own message */
      }
      urls.set(url, postImagePreviewUrl(folder, url, version));
    }
    rewriteImageUrls(tree, urls);
  }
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
