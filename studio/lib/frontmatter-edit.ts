// Edits frontmatter line by line: only the lines of fields that changed are
// rewritten, so every other line keeps its exact bytes (comments, spacing,
// hand-wrapped text). With no changes, the original bytes are reused exactly.
import { Document, isCollection, isMap, isNode, isScalar, isSeq, parseDocument, type Scalar, type YAMLMap } from "yaml";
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

type StringifyOptions = Parameters<Document["toString"]>[0];

// Applies the changes by re-serializing the whole frontmatter. Keeps values,
// comments and key order, but may tidy formatting of untouched lines. Used
// only when the line-level splice can't be done safely.
function rebuildAll(fmText: string, changes: FrontmatterChanges, options: StringifyOptions): string {
  const doc = parseDocument(fmText);
  for (const [key, value] of Object.entries(changes)) {
    if (isEmptyValue(value)) doc.delete(key);
    else doc.set(key, value);
  }
  return doc.toString(options).replace(/\n$/, "");
}

// Copies the original's style onto the new node, all the way down: a [flow]
// list stays flow, a quoted string keeps its quotes, and inside a rewritten
// block (say `hero:`) the values you didn't touch keep theirs.
function copyStyle(original: unknown, node: unknown): void {
  if (isScalar(original) && isScalar(node)) {
    if (typeof node.value === "string" && original.type) node.type = original.type;
    return;
  }
  if (!isCollection(original) || !isCollection(node)) return;
  if (original.flow) node.flow = true;
  if (isMap(original) && isMap(node)) {
    for (const pair of node.items) {
      const key = isScalar(pair.key) ? pair.key.value : pair.key;
      const match = original.items.find((p) => (isScalar(p.key) ? p.key.value : p.key) === key);
      if (match) copyStyle(match.value, pair.value);
    }
  } else if (isSeq(original) && isSeq(node)) {
    node.items.forEach((item, i) => copyStyle(original.items[i], item));
  }
}

// One "key: value" entry, styled like the field it replaces.
function serializePair(key: string, value: unknown, original: unknown, options: StringifyOptions): string {
  const doc = new Document({ [key]: value });
  copyStyle(original, (doc.contents as YAMLMap).items[0].value);
  return doc.toString(options).replace(/\n$/, "");
}

// Rewrites only the lines of the fields that changed and appends new ones,
// so every untouched line keeps its exact bytes. Returns null when the
// frontmatter isn't a plain block map (then the caller re-serializes).
function spliceChanges(fmText: string, changes: FrontmatterChanges, options: StringifyOptions): string | null {
  const doc = parseDocument(fmText);
  const map = doc.contents;
  if (!isMap(map) || map.flow) return null;

  const edits: { start: number; end: number; text: string }[] = [];
  const additions: string[] = [];
  let removedLast = false;
  for (const [key, value] of Object.entries(changes)) {
    const pairs = map.items.filter((p) => isScalar(p.key) && p.key.value === key);
    if (pairs.length > 1) return null;
    const pair = pairs[0];
    if (!pair) {
      if (!isEmptyValue(value)) additions.push(serializePair(key, value, undefined, options));
      continue;
    }
    const keyNode = pair.key as Scalar;
    const valueNode = isNode(pair.value) ? pair.value : null;
    if (!keyNode.range || (pair.value && !valueNode?.range)) return null;
    // The entry's lines: from the start of the key's line to the end of the
    // line holding the value's last character (not counting a trailing comment).
    const start = fmText.lastIndexOf("\n", keyNode.range[0] - 1) + 1;
    let last = (valueNode?.range ?? keyNode.range)[1] - 1;
    while (last > start && fmText[last] === "\n") last--;
    const lineEnd = fmText.indexOf("\n", last);
    const end = lineEnd === -1 ? fmText.length : lineEnd;
    if (isEmptyValue(value)) {
      // Remove the entry's lines with their newline. The last entry has no
      // newline after it; the one before it is trimmed once all edits are done,
      // so removing several entries at the end can't overlap.
      if (lineEnd === -1) {
        edits.push({ start, end, text: "" });
        removedLast = true;
      } else edits.push({ start, end: end + 1, text: "" });
      continue;
    }
    let text = serializePair(key, value, valueNode, options);
    // Keep a comment at the end of a one-line entry, e.g. "title: x   # draft".
    const tail = fmText.slice((valueNode?.range ?? keyNode.range)[1], end);
    if (!text.includes("\n") && /^\s+#/.test(tail) && !fmText.slice(start, last + 1).includes("\n")) text += tail;
    edits.push({ start, end, text });
  }

  let next = fmText;
  for (const e of edits.sort((a, b) => b.start - a.start)) next = next.slice(0, e.start) + e.text + next.slice(e.end);
  if (removedLast) next = next.replace(/\n+$/, "");
  if (additions.length) next = next.replace(/\n*$/, "") + (next.trim() ? "\n" : "") + additions.join("\n");
  return next;
}

// Applies changes to a whole YAML document (frontmatter text or a .yml file),
// rewriting only the lines of changed top-level keys. Keeps CRLF line endings.
export function editYaml(text: string, changes: FrontmatterChanges): string {
  if (Object.keys(changes).length === 0) return text;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lf = text.replace(/\r\n/g, "\n");
  const trailing = lf.match(/\n*$/)![0];
  const yamlText = lf.slice(0, lf.length - trailing.length);
  const options: StringifyOptions = {
    lineWidth: 0, // never fold long strings
    flowCollectionPadding: false, // keep [a, b], not [ a, b ]
    indentSeq: !/^- /m.test(yamlText), // match the file's list indentation
  };
  const fallback = rebuildAll(yamlText, changes, options);
  const spliced = spliceChanges(yamlText, changes, options);
  // Use the splice only if it parses to exactly the values the full rewrite gives.
  const same = (a: string, b: string) => {
    const x = parseDocument(a);
    return x.errors.length === 0 && JSON.stringify(x.toJS()) === JSON.stringify(parseDocument(b).toJS());
  };
  const next = spliced !== null && same(spliced, fallback) ? spliced : fallback;
  return (next + trailing).replace(/\n/g, eol);
}

export function rebuildPost(raw: string, changes: FrontmatterChanges, body: string): string {
  const m = match(raw);
  if (Object.keys(changes).length === 0) return m[0] + body;
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  return `---${eol}${editYaml(m[1], changes)}${eol}---${eol}${body}`;
}
