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

export const SUGGEST_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [...SUGGEST_FIELDS],
  properties: {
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
  },
};

// Kept under its old name for callers and tests.
export { ClaudeUnavailableError as SuggestUnavailableError, isClaudeAvailable } from "./claude";

export function buildSuggestPrompt(input: {
  body: string;
  frontmatter: Record<string, unknown>;
  fieldHelp: Record<string, string>;
  instructions?: string;
}): string {
  const lines = [
    "You write metadata for a blog post. Read the post and answer with JSON only, matching the schema you were given.",
    "",
    "Fields:",
    ...SUGGEST_FIELDS.map((f) => `- ${f}: ${input.fieldHelp[f] ?? ""}`),
    "",
    "Use the post's own terminology. Don't add facts that aren't in the post. Keep description under 160 characters.",
  ];
  if (input.instructions?.trim()) lines.push("", `Extra instructions from the author: ${input.instructions.trim()}`);
  lines.push("", "Current frontmatter (JSON):", JSON.stringify(input.frontmatter, null, 2), "", "Post body (Markdown):", input.body);
  return lines.join("\n");
}

function isSuggestion(value: unknown): value is Suggestion {
  const v = value as Suggestion;
  return (
    !!v &&
    typeof v.description === "string" &&
    typeof v.summary === "string" &&
    Array.isArray(v.answers) &&
    Array.isArray(v.faq) &&
    Array.isArray(v.topics)
  );
}

export function parseClaudeOutput(stdout: string): Suggestion {
  const value = parseStructuredOutput(stdout);
  if (!isSuggestion(value)) throw new Error("Claude Code's answer was missing fields");
  return value;
}

export async function suggestMetadata(
  input: Parameters<typeof buildSuggestPrompt>[0],
  opts: { bin?: string; timeoutMs?: number } = {},
): Promise<Suggestion> {
  return parseClaudeOutput(await runClaude(buildSuggestPrompt(input), SUGGEST_SCHEMA, { ...opts, feature: "Suggest metadata" }));
}
