import yaml from "js-yaml";

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export function parseFrontmatter(raw: string): {
  data: Record<string, unknown>;
  body: string;
} {
  const match = raw.match(FRONTMATTER_RE);
  if (!match) {
    throw new Error("File has no YAML frontmatter block (expected a leading --- ... --- section)");
  }
  const data = (yaml.load(match[1]) ?? {}) as Record<string, unknown>;
  const body = raw.slice(match[0].length);
  return { data, body };
}
