// Pure, so the editor can compute what changed in the browser.
export type FrontmatterChanges = Record<string, unknown>;

export const isEmptyValue = (v: unknown): boolean =>
  v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

// Keys whose value differs. A key that became empty maps to null (delete).
export function diffFrontmatter(before: Record<string, unknown>, after: Record<string, unknown>): FrontmatterChanges {
  const changes: FrontmatterChanges = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = isEmptyValue(before[key]) ? undefined : before[key];
    const b = isEmptyValue(after[key]) ? undefined : after[key];
    if (JSON.stringify(a) !== JSON.stringify(b)) changes[key] = b === undefined ? null : b;
  }
  return changes;
}
