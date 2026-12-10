import type { PanelReply } from "@semipress/extension-api";

export type PanelCall = (op: string, args: unknown) => Promise<{ ok: true; result: unknown } | { ok: false; error: string }>;

// Turns a panel's postMessage request into a reply. Returns null for anything
// that isn't a well-formed request, which the Studio then ignores.
export async function bridgeMessage(data: unknown, call: PanelCall): Promise<PanelReply | null> {
  if (!data || typeof data !== "object") return null;
  const { id, op, args } = data as Record<string, unknown>;
  if (typeof id !== "string" || typeof op !== "string") return null;
  const r = await call(op, args ?? {});
  return r.ok ? { id, ok: true, result: r.result } : { id, ok: false, error: r.error };
}
