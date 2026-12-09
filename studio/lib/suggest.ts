// Suggest metadata: drafts description, summary, answers, FAQ and topics
// with headless Claude Code (see lib/claude.ts).
import { parseStructuredOutput, runClaude } from "./claude";

export const SUGGEST_FIELDS = ["description", "summary", "answers", "faq", "topics"] as const;

export type Suggestion = {
  description: string;
  summary: string;
  answers: string[];
  faq: { q: string; a: string }[];
  topics: string[];
};

const stringList = { type: "array", items: { type: "string" } };

export type SuggestField = (typeof SUGGEST_FIELDS)[number];

const FIELD_SCHEMAS: Record<SuggestField, object> = {
  description: { type: "string", maxLength: 160 },
  summary: { type: "string" },
  answers: stringList,
  faq: {
    type: "array",
    items: {
      type: "object",
      additionalProperties: false,
      required: ["q", "a"],
      properties: { q: { type: "string" }, a: { type: "string" } },
    },
  },
  topics: stringList,
};

// The JSON schema Claude answers with, for the fields asked for.
export function suggestSchema(fields: readonly SuggestField[] = SUGGEST_FIELDS) {
  return {
    type: "object",
    additionalProperties: false,
    required: [...fields],
    properties: Object.fromEntries(fields.map((f) => [f, FIELD_SCHEMAS[f]])),
  };
}

export const SUGGEST_SCHEMA = suggestSchema();

// Kept under its old name for callers and tests.
export { ClaudeUnavailableError as SuggestUnavailableError, isClaudeAvailable } from "./claude";

export function buildSuggestPrompt(input: {
  body: string;
  frontmatter: Record<string, unknown>;
  fieldHelp: Record<string, string>;
  instructions?: string;
  fields?: readonly SuggestField[]; // all of SUGGEST_FIELDS when absent
}): string {
  const fields = input.fields ?? SUGGEST_FIELDS;
  const lines = [
    "You write metadata for a blog post. Read the post and answer with JSON only, matching the schema you were given.",
    "",
    "Fields:",
    ...fields.map((f) => `- ${f}: ${input.fieldHelp[f] ?? ""}`),
    "",
    "Use the post's own terminology. Don't add facts that aren't in the post." + (fields.includes("description") ? " Keep description under 160 characters." : ""),
  ];
  if (input.instructions?.trim()) lines.push("", `Extra instructions from the author: ${input.instructions.trim()}`);
  lines.push("", "Current frontmatter (JSON):", JSON.stringify(input.frontmatter, null, 2), "", "Post body (Markdown):", input.body);
  return lines.join("\n");
}

function hasFields(value: unknown, fields: readonly SuggestField[]): value is Partial<Suggestion> {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return fields.every((f) => (f === "description" || f === "summary" ? typeof v[f] === "string" : Array.isArray(v[f])));
}

export function parseClaudeOutput(stdout: string): Suggestion;
export function parseClaudeOutput(stdout: string, fields: readonly SuggestField[]): Partial<Suggestion>;
export function parseClaudeOutput(stdout: string, fields: readonly SuggestField[] = SUGGEST_FIELDS): Partial<Suggestion> {
  const value = parseStructuredOutput(stdout);
  if (!hasFields(value, fields)) throw new Error("Claude Code's answer was missing fields");
  return value;
}

export async function suggestMetadata(
  input: Parameters<typeof buildSuggestPrompt>[0],
  opts: { bin?: string; timeoutMs?: number } = {},
): Promise<Partial<Suggestion>> {
  const fields = input.fields ?? SUGGEST_FIELDS;
  const stdout = await runClaude(buildSuggestPrompt(input), suggestSchema(fields), { ...opts, feature: "Suggest metadata" });
  return parseClaudeOutput(stdout, fields);
}
