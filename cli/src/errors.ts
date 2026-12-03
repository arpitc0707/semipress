// cli/src/errors.ts
// Custom error classes let the CLI exit with a distinct, meaningful code for
// each kind of failure instead of collapsing everything to a bare exit 1.

export class UsageError extends Error {}
export class ValidationError extends Error {}
export class ConfigError extends Error {}
export class NetworkError extends Error {}

export type ErrorType = "usage" | "validation" | "config" | "network" | "conflict" | "unexpected";

const EXIT_CODES: Record<ErrorType, number> = {
  unexpected: 1,
  usage: 2,
  validation: 3,
  config: 4,
  network: 5,
  conflict: 6,
};

function hasStringCode(err: unknown): err is { code: string } {
  return typeof err === "object" && err !== null && typeof (err as { code?: unknown }).code === "string";
}

export function classifyError(err: unknown): { type: ErrorType; exitCode: number; message: string } {
  const message = err instanceof Error ? err.message : String(err);

  let type: ErrorType;
  if (err instanceof ValidationError) type = "validation";
  else if (err instanceof ConfigError) type = "config";
  else if (err instanceof UsageError) type = "usage";
  else if (err instanceof NetworkError) type = "network";
  // Postgres' unique_violation code — anything else carrying a .code (driver
  // errors, ECONNREFUSED, etc.) is treated as a network/database failure.
  else if (hasStringCode(err) && err.code === "23505") type = "conflict";
  else if (hasStringCode(err)) type = "network";
  else type = "unexpected";

  return { type, exitCode: EXIT_CODES[type], message };
}
