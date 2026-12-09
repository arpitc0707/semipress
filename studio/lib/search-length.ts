// Live character counts for the fields search results show: Google cuts a
// title off at about 60 characters and a description at about 160.
export const SEARCH_LIMITS: Record<string, number> = { title: 60, description: 160 };

export function searchLength(name: string, value: unknown): { count: number; limit: number; over: boolean } | null {
  const limit = SEARCH_LIMITS[name];
  if (!limit) return null;
  const count = typeof value === "string" ? [...value.trim()].length : 0;
  return { count, limit, over: count > limit };
}
