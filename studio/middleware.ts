import { NextResponse, type NextRequest } from "next/server";
import { decideAccess, TOKEN_COOKIE } from "./lib/auth";
import { deniedPage } from "./lib/denied-page";

export function middleware(request: NextRequest) {
  const token = process.env.STUDIO_TOKEN;
  const decision = decideAccess(
    {
      method: request.method,
      url: request.url,
      host: request.headers.get("host"),
      origin: request.headers.get("origin"),
      cookieToken: request.cookies.get(TOKEN_COOKIE)?.value,
    },
    token,
  );
  if (decision.kind === "allow") return NextResponse.next();
  if (decision.kind === "set-cookie") {
    const response = new NextResponse(null, { status: 307, headers: { location: new URL(decision.redirectTo, `http://${request.headers.get("host")}`).toString() } });
    response.cookies.set(TOKEN_COOKIE, token!, { httpOnly: true, sameSite: "strict", path: "/" });
    return response;
  }
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: { type: "auth", message: decision.reason } }, { status: 403 });
  }
  return new NextResponse(deniedPage(decision.reason), { status: 403, headers: { "content-type": "text/html; charset=utf-8" } });
}

export const config = { matcher: ["/((?!_next/).*)"] };
