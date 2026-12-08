// Reads and checks a Make diagram request body.
import { StudioError } from "@/lib/errors";
import type { DiagramRequest } from "@/lib/make-diagram";

export function readDiagramRequest(input: Record<string, unknown>): DiagramRequest {
  const format = input.format === "erd" ? "erd" : input.format === "canvas" ? "canvas" : null;
  if (!format) throw new StudioError("Expected format canvas or erd", 400);
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const selection = str(input.selection);
  if (!selection.trim() && !str(input.previous)) throw new StudioError("Select some text in the post first", 400);
  return {
    format,
    selection,
    title: str(input.title),
    body: str(input.body),
    instructions: str(input.instructions) || undefined,
    previous: str(input.previous) || undefined,
    change: str(input.change) || undefined,
  };
}
