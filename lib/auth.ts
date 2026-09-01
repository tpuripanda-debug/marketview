// JWT auth + role model. This module is imported from middleware.ts, which
// Next.js runs on the Edge runtime — no Node `crypto`, no bcrypt. It stays
// dependency-light on purpose: only `jose` (WebCrypto-backed HMAC), so the
// exact same verify path runs in middleware (Edge) and in API route
// handlers (Node). The bcrypt-backed credential store lives in
// lib/users.ts, which only Node-runtime API routes import.

import { SignJWT, jwtVerify } from "jose";

export type Role = "TRADER" | "OPS" | "RISK";

export interface SessionUser {
  sub: string; // username, also the unique "maker" identity
  name: string;
  role: Role;
  desk: string;
}

const secretKey = new TextEncoder().encode(
  process.env.JWT_SECRET ?? "marketview-dev-secret-do-not-ship"
);
export const AUTH_COOKIE = "mv_session";
const TOKEN_TTL_SECONDS = 60 * 60 * 8; // 8h shift

export async function issueToken(user: { username: string; name: string; role: Role; desk: string }): Promise<string> {
  const payload: SessionUser = {
    sub: user.username,
    name: user.name,
    role: user.role,
    desk: user.desk,
  };
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(secretKey);
}

export async function verifyToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey);
    return payload as unknown as SessionUser;
  } catch {
    return null;
  }
}

// Route -> roles allowed. Enforced in middleware.ts (server-side redirect)
// AND re-checked in each API route handler — never trust client-hidden UI.
export const ROUTE_ROLES: Record<string, Role[]> = {
  "/dashboard/blotter": ["TRADER", "OPS", "RISK"],
  "/dashboard/depth": ["TRADER", "OPS", "RISK"],
  "/dashboard/positions": ["TRADER", "OPS", "RISK"],
  "/dashboard/limits": ["TRADER", "OPS", "RISK"],
  "/dashboard/risk": ["RISK", "OPS"],
};

export function canApprove(role: Role): boolean {
  return role === "RISK" || role === "OPS";
}

// Server-side session read for API route handlers — the same JWT cookie
// middleware.ts already gated the page navigation on, re-verified here so
// an API call can never rely solely on the client having reached the page.
export async function getSession(req: Request): Promise<SessionUser | null> {
  const cookieHeader = req.headers.get("cookie") ?? "";
  const match = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${AUTH_COOKIE}=`));
  if (!match) return null;
  const token = decodeURIComponent(match.slice(AUTH_COOKIE.length + 1));
  return verifyToken(token);
}
