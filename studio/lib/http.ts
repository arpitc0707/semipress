import { NextResponse } from "next/server";
import { classifyError, type ErrorType } from "@semipress/cli/lib";
import { StudioError } from "./errors";

const STATUS: Record<ErrorType, number> = {
  usage: 400,
  validation: 422,
  config: 500,
  network: 502,
  conflict: 409,
  unexpected: 500,
};

export function toErrorResponse(err: unknown): NextResponse {
  if (err instanceof StudioError) {
    return NextResponse.json({ error: { type: "studio", message: err.message } }, { status: err.status });
  }
  const { type, message } = classifyError(err);
  return NextResponse.json({ error: { type, message } }, { status: STATUS[type] });
}
