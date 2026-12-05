import { NextResponse } from "next/server";
import { getSchema } from "@semipress/cli/lib";
import { isClaudeAvailable, suggestMetadata } from "@/lib/suggest";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ available: await isClaudeAvailable() });
}

export async function POST(request: Request) {
  try {
    const { body, frontmatter, instructions } = (await request.json()) as {
      body: string;
      frontmatter: Record<string, unknown>;
      instructions?: string;
    };
    const fieldHelp = Object.fromEntries(getSchema().post.frontmatter.map((f) => [f.name, f.description ?? ""]));
    const suggestion = await suggestMetadata({ body: String(body ?? ""), frontmatter: frontmatter ?? {}, fieldHelp, instructions });
    return NextResponse.json({ suggestion });
  } catch (err) {
    return toErrorResponse(err);
  }
}
