// Demo credential store — bcrypt hashed, in-memory. Node-runtime only
// (bcryptjs needs process.nextTick/setImmediate, unavailable on the Edge
// runtime), so this file is imported exclusively from API route handlers,
// never from middleware.ts. Swap for a real identity provider before this
// ever touches production.
import bcrypt from "bcryptjs";
import type { Role } from "./auth";

export interface DemoUser {
  username: string;
  name: string;
  role: Role;
  desk: string;
  passwordHash: string;
}

const DEMO_PASSWORDS: Record<string, string> = {
  "j.reyes": "trader123",
  "m.okafor": "ops123",
  "s.lindqvist": "risk123",
};

export const DEMO_USERS: DemoUser[] = [
  { username: "j.reyes", name: "Julia Reyes", role: "TRADER", desk: "eq-cash", passwordHash: "" },
  { username: "m.okafor", name: "Mide Okafor", role: "OPS", desk: "eq-cash", passwordHash: "" },
  { username: "s.lindqvist", name: "Sofia Lindqvist", role: "RISK", desk: "macro", passwordHash: "" },
];
for (const u of DEMO_USERS) {
  u.passwordHash = bcrypt.hashSync(DEMO_PASSWORDS[u.username], 10);
}

export function findUser(username: string): DemoUser | undefined {
  return DEMO_USERS.find((u) => u.username === username);
}

export function verifyPassword(username: string, password: string): boolean {
  const u = findUser(username);
  if (!u) return false;
  return bcrypt.compareSync(password, u.passwordHash);
}
