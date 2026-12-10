// cli/src/extensions/site-entry.ts
// Adds and removes an extension's entry in site.yml. Both edit the file as text so
// everything the author wrote (spacing, comments, blank lines, line endings) stays
// byte-for-byte; the yaml package parses the file only to find where things are.
// Add appends a new `extensions:` block, or a new entry after the last one in an
// existing block-style map; other shapes fall back to the yaml Document API. Remove cuts the entry's own lines (and the
// `extensions:` line when it was the last entry); flow-style maps fall back to the
// Document API too. A site.yml with syntax errors or a non-mapping top level throws
// ConfigError.
import fs from "node:fs/promises";
import { parseDocument, isMap, isScalar, type YAMLMap, type Document } from "yaml";
import { ConfigError } from "../errors.js";

async function load(siteYmlPath: string): Promise<{ raw: string; doc: Document.Parsed }> {
  const raw = await fs.readFile(siteYmlPath, "utf8");
  const doc = parseDocument(raw);
  if (doc.errors.length > 0) {
    throw new ConfigError(`site.yml has a YAML error and can't be edited: ${doc.errors[0].message.split("\n")[0]}`);
  }
  if (doc.contents !== null && !isMap(doc.contents)) {
    throw new ConfigError("site.yml must be a mapping of settings at the top level.");
  }
  return { raw, doc };
}

export async function hasSiteEntry(siteYmlPath: string, id: string): Promise<boolean> {
  const { doc } = await load(siteYmlPath);
  return doc.hasIn(["extensions", id]);
}

/** Returns false when site.yml already has an entry for the id. */
export async function addSiteEntry(siteYmlPath: string, id: string, exampleSettings?: string): Promise<boolean> {
  const { raw, doc } = await load(siteYmlPath);
  if (doc.hasIn(["extensions", id])) return false;
  const entryLines = (indent: string) => {
    const lines = [`${indent}${id}:`, `${indent}  folder: ${id}/`];
    if (exampleSettings?.trim()) {
      lines.push(`${indent}  # settings:`, ...exampleSettings.trimEnd().split("\n").map((l) => `${indent}  #   ${l}`));
    }
    return lines;
  };
  if (!doc.has("extensions")) {
    const eol = raw.includes("\r\n") ? "\r\n" : "\n";
    const body = ["extensions:", ...entryLines("  ")].join(eol);
    await fs.writeFile(siteYmlPath, `${raw}${raw === "" || raw.endsWith("\n") ? "" : eol}${body}${eol}`);
    return true;
  }
  const inserted = insertEntry(doc, raw, entryLines);
  if (inserted !== undefined) {
    await fs.writeFile(siteYmlPath, inserted);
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
  const { raw, doc } = await load(siteYmlPath);
  if (!doc.hasIn(["extensions", id])) return false;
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

const lineOf = (raw: string, offset: number) => raw.slice(0, offset).split("\n").length - 1;
const indentOf = (line: string) => line.length - line.trimStart().length;
const isBlank = (line: string) => line.trim() === "";

// Cuts the entry's own lines out of the text: its key line plus every following line
// indented deeper than the key (comments included), stopping at the first non-blank
// line at or below the key's indent. Blank lines after the block stay. Returns
// undefined for shapes it can't cut safely (flow style).
function spliceOut(doc: Document.Parsed, raw: string, id: string): string | undefined {
  const pairs = doc.contents && isMap(doc.contents) ? doc.contents.items : [];
  const ext = pairs.find((p) => isScalar(p.key) && p.key.value === "extensions");
  const map = ext?.value;
  if (!ext || !isMap(map) || map.flow || !isScalar(ext.key) || !ext.key.range) return undefined;
  const item = map.items.find((p) => isScalar(p.key) && p.key.value === id);
  if (!item || !isScalar(item.key) || !item.key.range) return undefined;

  const lines = raw.split("\n"); // a CRLF file keeps its \r on each line, so it round-trips
  const keyLine = lineOf(raw, item.key.range[0]);
  const keyIndent = indentOf(lines[keyLine]);
  if (lines[keyLine].trimStart().startsWith("{") || keyIndent === 0) return undefined;

  let last = keyLine;
  for (let i = keyLine + 1; i < lines.length; i++) {
    if (isBlank(lines[i])) continue;
    if (indentOf(lines[i]) <= keyIndent) break;
    last = i;
  }
  const from = map.items.length === 1 ? lineOf(raw, ext.key.range[0]) : keyLine;
  lines.splice(from, last - from + 1);
  return lines.join("\n");
}

// Inserts the new entry's lines after the last line of an existing block-style
// `extensions` map, in the same indentation as its other entries. Returns undefined
// for other shapes (empty or flow-style map), which use the Document API instead.
function insertEntry(doc: Document.Parsed, raw: string, entryLines: (indent: string) => string[]): string | undefined {
  const pairs = doc.contents && isMap(doc.contents) ? doc.contents.items : [];
  const ext = pairs.find((p) => isScalar(p.key) && p.key.value === "extensions");
  const map = ext?.value;
  if (!ext || !isMap(map) || map.flow || map.items.length === 0 || !isScalar(ext.key) || !ext.key.range) return undefined;
  const first = map.items[0].key;
  if (!isScalar(first) || !first.range) return undefined;
  const lines = raw.split("\n");
  const extLine = lineOf(raw, ext.key.range[0]);
  const keyLine = lineOf(raw, first.range[0]);
  const keyIndent = indentOf(lines[keyLine]);
  if (keyIndent === 0 || keyLine === extLine) return undefined;
  let last = keyLine;
  for (let i = keyLine + 1; i < lines.length; i++) {
    if (isBlank(lines[i])) continue;
    if (indentOf(lines[i]) < keyIndent) break;
    last = i;
  }
  const cr = lines[last].endsWith("\r") ? "\r" : "";
  lines.splice(last + 1, 0, ...entryLines(" ".repeat(keyIndent)).map((l) => l + cr));
  return lines.join("\n");
}
