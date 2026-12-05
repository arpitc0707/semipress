import { NextResponse, type NextRequest } from "next/server";
import { decideAccess, TOKEN_COOKIE } from "./lib/auth";

export function middleware(request: NextRequest) {
  const token = process.env.STUDIO_TOKEN;
  const decision = decideAccess(
    {
      method: request.method,
      url: request.url,
      origin: request.headers.get("origin"),
      cookieToken: request.cookies.get(TOKEN_COOKIE)?.value,
    },
    token,
  );
  if (decision.kind === "allow") return NextResponse.next();
  if (decision.kind === "set-cookie") {
    const response = NextResponse.redirect(decision.redirectTo);
    response.cookies.set(TOKEN_COOKIE, token!, { httpOnly: true, sameSite: "strict", path: "/" });
    return response;
  }
  return new NextResponse(decision.reason, { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
}

export const config = { matcher: ["/((?!_next/).*)"] };
