import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, issueToken } from "@/lib/auth";
import { findUser, verifyPassword } from "@/lib/users";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const username = body?.username as string | undefined;
  const password = body?.password as string | undefined;

  if (!username || !password) {
    return NextResponse.json({ error: "username and password required" }, { status: 400 });
  }

  const user = findUser(username);
  if (!user || !verifyPassword(username, password)) {
    return NextResponse.json({ error: "invalid credentials" }, { status: 401 });
  }

  const token = await issueToken(user);
  const res = NextResponse.json({
    ok: true,
    user: { username: user.username, name: user.name, role: user.role, desk: user.desk },
  });
  res.cookies.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
