// Questions it answers and FAQ are for AI tools only (they go in the post's
// /p/<slug>.md). The Studio fills them when the author sets Status to
// Published, so nobody has to remember to; it never overwrites what's there.
import { isEmptyValue } from "./diff";

export const AI_FIELDS = ["answers", "faq"] as const;
export type AiField = (typeof AI_FIELDS)[number];

function isBlank(value: unknown): boolean {
  if (Array.isArray(value)) return value.every((item) => (typeof item === "string" ? item.trim() === "" : isEmptyValue(item)));
  return isEmptyValue(value);
}

// The AI fields to fill when status changes from `previous` to `next`.
export function fieldsToFillOnPublish(previous: unknown, next: unknown, data: Record<string, unknown>): AiField[] {
  if (next !== "published" || previous === "published") return [];
  return AI_FIELDS.filter((f) => isBlank(data[f]));
}

// The part of a suggestion that lands on still-empty fields.
export function emptyOnly(current: Record<string, unknown>, suggestion: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(suggestion).filter(([k, v]) => isBlank(current[k]) && !isBlank(v)));
}
