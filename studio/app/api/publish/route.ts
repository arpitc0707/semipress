import { NextResponse } from "next/server";
import { publishContent } from "@semipress/cli/lib";
import { getContentDir } from "@/lib/config";
import { createPublishFlow } from "@/lib/publish-flow";
import { fakePublish } from "@/lib/fake-publisher";
import { toErrorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as { mode?: string; fingerprint?: string };
    const publisher = process.env.STUDIO_FAKE_PUBLISH === "1" ? fakePublish : publishContent;
    const flow = createPublishFlow(getContentDir(), publisher);
    if (input.mode === "dry-run") return NextResponse.json(await flow.dryRun());
    if (input.mode === "publish" && typeof input.fingerprint === "string") {
      return NextResponse.json(await flow.publish(input.fingerprint));
    }
    return NextResponse.json({ error: { type: "usage", message: 'Expected mode "dry-run", or "publish" with a fingerprint' } }, { status: 400 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
