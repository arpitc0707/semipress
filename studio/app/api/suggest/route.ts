import { NextResponse } from "next/server";
import { getSchema } from "@semipress/cli/lib";
import { isClaudeAvailable, suggestMetadata, SUGGEST_FIELDS, type SuggestField } from "@/lib/suggest";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ available: await isClaudeAvailable() });
}

export async function POST(request: Request) {
  try {
    const { body, frontmatter, instructions, fields } = (await request.json()) as {
      body: string;
      frontmatter: Record<string, unknown>;
      instructions?: string;
      fields?: string[]; // only these of SUGGEST_FIELDS; all when absent
    };
    const asked = Array.isArray(fields) ? SUGGEST_FIELDS.filter((f) => fields.includes(f)) : [...SUGGEST_FIELDS];
    if (!asked.length) return NextResponse.json({ error: "No fields to suggest" }, { status: 400 });
    const fieldHelp = Object.fromEntries(getSchema().post.frontmatter.map((f) => [f.name, f.description ?? ""]));
    const all = await suggestMetadata({ body: String(body ?? ""), frontmatter: frontmatter ?? {}, fieldHelp, instructions, fields: asked });
    const suggestion = Object.fromEntries(asked.map((f: SuggestField) => [f, all[f]]));
    return NextResponse.json({ suggestion });
  } catch (err) {
    return toErrorResponse(err);
  }
}
