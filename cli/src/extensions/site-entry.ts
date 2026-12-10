// cli/src/extensions/site-entry.ts
// Adds and removes an extension's entry in site.yml without disturbing the
// author's formatting or comments (the yaml package's Document API).
import fs from "node:fs/promises";
import { parseDocument, isMap, isScalar, type YAMLMap, type Document } from "yaml";

export async function hasSiteEntry(siteYmlPath: string, id: string): Promise<boolean> {
  const doc = parseDocument(await fs.readFile(siteYmlPath, "utf8"));
  return doc.hasIn(["extensions", id]);
}

/** Returns false when site.yml already has an entry for the id. */
export async function addSiteEntry(siteYmlPath: string, id: string, exampleSettings?: string): Promise<boolean> {
  const doc = parseDocument(await fs.readFile(siteYmlPath, "utf8"));
  if (doc.hasIn(["extensions", id])) return false;
  const raw = await fs.readFile(siteYmlPath, "utf8");
  if (!doc.has("extensions") && doc.errors.length === 0) {
    // Append as text so the rest of the file stays byte-for-byte as the author wrote it.
    const lines = [`extensions:`, `  ${id}:`, `    folder: ${id}/`];
    if (exampleSettings?.trim()) {
      lines.push("    # settings:", ...exampleSettings.trimEnd().split("\n").map((l) => `    #   ${l}`));
    }
    await fs.writeFile(siteYmlPath, `${raw}${raw === "" || raw.endsWith("\n") ? "" : "\n"}${lines.join("\n")}\n`);
    return true;
  }
  if (!isMap(doc.get("extensions"))) doc.set("extensions", doc.createNode({}));
  const entry = doc.createNode({ folder: `${id}/` }) as YAMLMap;
  if (exampleSettings?.trim()) {
    const lines = ["settings:", ...exampleSettings.trimEnd().split("\n").map((l) => `  ${l}`)];
    entry.comment = lines.map((l) => ` ${l}`).join("\n");
  }
  (doc.get("extensions") as YAMLMap).set(id, entry);
  await fs.writeFile(siteYmlPath, doc.toString());
  return true;
}

/** Returns false when there was no entry. Drops `extensions` when it ends up empty. */
export async function removeSiteEntry(siteYmlPath: string, id: string): Promise<boolean> {
  const doc = parseDocument(await fs.readFile(siteYmlPath, "utf8"));
  if (!doc.hasIn(["extensions", id])) return false;
  const raw = await fs.readFile(siteYmlPath, "utf8");
  const spliced = spliceOut(doc, raw, id);
  if (spliced !== undefined) {
    await fs.writeFile(siteYmlPath, spliced);
    return true;
  }
  doc.deleteIn(["extensions", id]);
  const rest = doc.get("extensions");
  if (isMap(rest) && rest.items.length === 0) doc.delete("extensions");
  await fs.writeFile(siteYmlPath, doc.toString());
  return true;
}

const lineStart = (raw: string, at: number) => raw.lastIndexOf("\n", at - 1) + 1;

// Cuts the entry's own lines out of the text, so everything else keeps its exact
// formatting. Returns undefined for shapes it can't cut safely (flow style).
function spliceOut(doc: Document.Parsed, raw: string, id: string): string | undefined {
  const pairs = doc.contents && isMap(doc.contents) ? doc.contents.items : [];
  const ext = pairs.find((p) => isScalar(p.key) && p.key.value === "extensions");
  const map = ext?.value;
  if (!ext || !isMap(map) || map.flow || !map.range || !isScalar(ext.key) || !ext.key.range) return undefined;
  const item = map.items.find((p) => isScalar(p.key) && p.key.value === id);
  if (!item || !isScalar(item.key) || !item.key.range || !isMap(item.value) || !item.value.range) return undefined;
  const [from, to] =
    map.items.length === 1
      ? [lineStart(raw, ext.key.range[0]), map.range[2]]
      : [lineStart(raw, item.key.range[0]), item.value.range[2]];
  return raw.slice(0, from) + raw.slice(to);
}
