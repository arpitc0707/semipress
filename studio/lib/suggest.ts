// Suggest metadata: headless Claude Code on the author's machine, with the
// author's own Claude plan (no API key) and no tools, so it can only answer.
import { execFile } from "node:child_process";
import { StudioError } from "./errors";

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

export class SuggestUnavailableError extends StudioError {
  constructor(message: string) {
    super(message, 503);
  }
}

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
  let outer: { is_error?: boolean; result?: unknown; structured_output?: unknown };
  try {
    outer = JSON.parse(stdout);
  } catch {
    throw new Error("Claude Code returned output that isn't JSON");
  }
  if (outer?.is_error) throw new Error(`Claude Code reported an error: ${String(outer.result ?? "unknown error")}`);
  let value = outer?.structured_output;
  if (value === undefined && typeof outer?.result === "string") {
    try {
      value = JSON.parse(outer.result);
    } catch {
      throw new Error("Claude Code's answer wasn't the expected JSON");
    }
  }
  if (!isSuggestion(value)) throw new Error("Claude Code's answer was missing fields");
  return value;
}

export function runClaude(prompt: string, opts: { bin?: string; timeoutMs?: number } = {}): Promise<string> {
  const bin = opts.bin ?? process.env.STUDIO_CLAUDE_BIN ?? "claude";
  const args = [
    "-p",
    prompt,
    "--output-format",
    "json",
    "--json-schema",
    JSON.stringify(SUGGEST_SCHEMA),
    "--no-session-persistence",
    "--tools",
    "",
  ];
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: opts.timeoutMs ?? 180_000, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout);
      const e = err as NodeJS.ErrnoException & { killed?: boolean };
      if (e.code === "ENOENT") {
        return reject(new SuggestUnavailableError("Claude Code isn't installed: no `claude` command was found. Install it to use Suggest metadata."));
      }
      if (e.killed) return reject(new Error("Claude Code took too long and was stopped. Try again."));
      try {
        parseClaudeOutput(stdout); // surfaces Claude's own error message when there is one
      } catch (parsed) {
        if ((parsed as Error).message.startsWith("Claude Code reported")) return reject(parsed);
      }
      reject(new Error(`Claude Code failed: ${(stderr || stdout || e.message).trim().slice(0, 500)}`));
    });
  });
}

export function isClaudeAvailable(bin = process.env.STUDIO_CLAUDE_BIN ?? "claude"): Promise<boolean> {
  return new Promise((resolve) => execFile(bin, ["--version"], { timeout: 10_000 }, (err) => resolve(!err)));
}

export async function suggestMetadata(
  input: Parameters<typeof buildSuggestPrompt>[0],
  opts: { bin?: string; timeoutMs?: number } = {},
): Promise<Suggestion> {
  return parseClaudeOutput(await runClaude(buildSuggestPrompt(input), opts));
}
