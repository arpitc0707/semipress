// Headless Claude Code on the author's machine, with the author's own Claude
// plan (no API key) and no tools, so it can only answer: the Studio writes
// any files itself. Shared by Suggest metadata and Make diagram.
import { execFile } from "node:child_process";
import { StudioError } from "./errors";

export class ClaudeUnavailableError extends StudioError {
  constructor(message: string) {
    super(message, 503);
  }
}

// The structured answer from `claude -p --output-format json --json-schema`.
export function parseStructuredOutput(stdout: string): unknown {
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
  return value;
}

export type RunOptions = { bin?: string; timeoutMs?: number; signal?: AbortSignal; feature?: string };

export function runClaude(prompt: string, schema: object, opts: RunOptions = {}): Promise<string> {
  const bin = opts.bin ?? process.env.STUDIO_CLAUDE_BIN ?? "claude";
  const args = ["-p", prompt, "--output-format", "json", "--json-schema", JSON.stringify(schema), "--no-session-persistence", "--tools", ""];
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { timeout: opts.timeoutMs ?? 180_000, maxBuffer: 20 * 1024 * 1024, signal: opts.signal },
      (err, stdout, stderr) => {
        if (!err) return resolve(stdout);
        const e = err as NodeJS.ErrnoException & { killed?: boolean };
        if (e.code === "ENOENT") {
          return reject(
            new ClaudeUnavailableError(`Claude Code isn't installed: no \`claude\` command was found. Install it to use ${opts.feature ?? "this"}.`),
          );
        }
        if (e.name === "AbortError" || opts.signal?.aborted) return reject(new StudioError("Cancelled.", 499));
        if (e.killed) return reject(new Error("Claude Code took too long and was stopped. Try again."));
        try {
          parseStructuredOutput(stdout); // surfaces Claude's own error message when there is one
        } catch (parsed) {
          if ((parsed as Error).message.startsWith("Claude Code reported")) return reject(parsed);
        }
        reject(new Error(`Claude Code failed: ${(stderr || stdout || e.message).trim().slice(0, 500)}`));
      },
    );
  });
}

export function isClaudeAvailable(bin = process.env.STUDIO_CLAUDE_BIN ?? "claude"): Promise<boolean> {
  return new Promise((resolve) => execFile(bin, ["--version"], { timeout: 10_000 }, (err) => resolve(!err)));
}
