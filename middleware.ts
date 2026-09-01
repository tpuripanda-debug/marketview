import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, ROUTE_ROLES, verifyToken, type Role } from "@/lib/auth";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (!pathname.startsWith("/dashboard")) return NextResponse.next();

  const token = req.cookies.get(AUTH_COOKIE)?.value;
  const session = token ? await verifyToken(token) : null;

  if (!session) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  const matched = Object.keys(ROUTE_ROLES).find((route) => pathname.startsWith(route));
  if (matched) {
    const allowed = ROUTE_ROLES[matched] as Role[];
    if (!allowed.includes(session.role)) {
      const url = req.nextUrl.clone();
      url.pathname = "/dashboard/blotter";
      url.searchParams.set("denied", matched);
      return NextResponse.redirect(url);
    }
  }

  const res = NextResponse.next();
  res.headers.set("x-mv-user", session.sub);
  res.headers.set("x-mv-role", session.role);
  return res;
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
