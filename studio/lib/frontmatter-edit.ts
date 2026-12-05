// Edits frontmatter in place with the yaml Document API, so comments, key
// order and quoting of untouched fields survive. With no changes, the
// original bytes are reused exactly.
import { parseDocument } from "yaml";
import { isEmptyValue, type FrontmatterChanges } from "./diff";

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

function match(raw: string): RegExpMatchArray {
  const m = raw.match(FM_RE);
  if (!m) throw new Error("File has no YAML frontmatter block (expected a leading --- ... --- section)");
  return m;
}

export function splitPost(raw: string): { fmText: string; data: Record<string, unknown>; body: string } {
  const m = match(raw);
  const doc = parseDocument(m[1]);
  if (doc.errors.length) throw new Error(`Invalid frontmatter: ${doc.errors[0].message}`);
  return { fmText: m[1], data: (doc.toJS() ?? {}) as Record<string, unknown>, body: raw.slice(m[0].length) };
}

export function rebuildPost(raw: string, changes: FrontmatterChanges, body: string): string {
  const m = match(raw);
  const keys = Object.keys(changes);
  if (keys.length === 0) return m[0] + body;

  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const fmText = m[1].replace(/\r\n/g, "\n");
  const doc = parseDocument(fmText);
  for (const key of keys) {
    const value = changes[key];
    if (isEmptyValue(value)) doc.delete(key);
    else doc.set(key, value);
  }
  const next = doc
    .toString({
      lineWidth: 0, // never fold long strings
      flowCollectionPadding: false, // keep [a, b], not [ a, b ]
      indentSeq: !/^- /m.test(fmText), // match the file's list indentation
    })
    .replace(/\n$/, "")
    .replace(/\n/g, eol);
  return `---${eol}${next}${eol}---${eol}${body}`;
}
