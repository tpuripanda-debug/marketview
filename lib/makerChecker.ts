// Maker-checker enforcement for limit overrides. This is the module the
// resume line "maker-checker approval flow gating every limit override" has
// to be true of — every rule here is enforced server-side (called only from
// API route handlers, never trusted from the client) and unit-tested in
// tests/unit/makerChecker.test.ts.
//
// Storage is an in-process array. That is a deliberate, documented scope
// cut for a portfolio project (see PROGRESS.md) — swap for a real table
// keyed by request id before this is anything but a demo.

import type { Role } from "./auth";

export type OverrideStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface LimitOverrideRequest {
  id: string;
  desk: string;
  symbol: string;
  currentLimit: number;
  requestedLimit: number;
  reason: string;
  makerUsername: string;
  makerRole: Role;
  status: OverrideStatus;
  checkerUsername: string | null;
  checkerRole: Role | null;
  checkerNote: string | null;
  createdAt: number;
  decidedAt: number | null;
}

export interface AuditEntry {
  id: string;
  requestId: string;
  action: "CREATED" | "APPROVED" | "REJECTED";
  actorUsername: string;
  actorRole: Role;
  detail: string;
  ts: number;
}

// Storage lives on globalThis, not a plain module-level closure. Next.js
// dev mode recompiles route bundles independently and can re-execute this
// module's top level more than once across requests (each API route is
// its own webpack entry) — a plain `const requests = []` would silently
// reset between an override POST and the next GET, which is exactly the
// kind of "worked once, then state vanished" bug the profile's debugging
// rules exist to catch. Pinning the store to globalThis makes it survive
// module re-evaluation the same way the common Prisma-client-on-globalThis
// pattern does for dev HMR.
const g = globalThis as unknown as {
  __mvMakerChecker?: { seq: number; requests: LimitOverrideRequest[]; audit: AuditEntry[] };
};
if (!g.__mvMakerChecker) {
  g.__mvMakerChecker = { seq: 0, requests: [], audit: [] };
}
const store = g.__mvMakerChecker;
const requests = store.requests;
const audit = store.audit;
function nextSeq() {
  store.seq += 1;
  return store.seq;
}

export class MakerCheckerError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export function listRequests(): LimitOverrideRequest[] {
  return [...requests].sort((a, b) => b.createdAt - a.createdAt);
}

export function listAudit(): AuditEntry[] {
  return [...audit].sort((a, b) => b.ts - a.ts);
}

export function createOverrideRequest(input: {
  desk: string;
  symbol: string;
  currentLimit: number;
  requestedLimit: number;
  reason: string;
  makerUsername: string;
  makerRole: Role;
}): LimitOverrideRequest {
  if (input.makerRole !== "TRADER" && input.makerRole !== "OPS") {
    throw new MakerCheckerError(
      "FORBIDDEN_MAKER",
      `role ${input.makerRole} cannot create a limit override request`
    );
  }
  if (!input.reason || input.reason.trim().length < 8) {
    throw new MakerCheckerError(
      "REASON_REQUIRED",
      "a substantive reason (>= 8 chars) is required for a limit override request"
    );
  }
  if (input.requestedLimit <= 0) {
    throw new MakerCheckerError("INVALID_LIMIT", "requested limit must be > 0");
  }

  const id = nextSeq();
  const req: LimitOverrideRequest = {
    id: `OVR-${id.toString().padStart(6, "0")}`,
    desk: input.desk,
    symbol: input.symbol,
    currentLimit: input.currentLimit,
    requestedLimit: input.requestedLimit,
    reason: input.reason.trim(),
    makerUsername: input.makerUsername,
    makerRole: input.makerRole,
    status: "PENDING",
    checkerUsername: null,
    checkerRole: null,
    checkerNote: null,
    createdAt: Date.now(),
    decidedAt: null,
  };
  requests.push(req);
  audit.push({
    id: `AUD-${audit.length + 1}`,
    requestId: req.id,
    action: "CREATED",
    actorUsername: input.makerUsername,
    actorRole: input.makerRole,
    detail: `requested limit change ${input.currentLimit} -> ${input.requestedLimit} on ${input.symbol}/${input.desk}: ${req.reason}`,
    ts: req.createdAt,
  });
  return req;
}

export function decideOverrideRequest(input: {
  requestId: string;
  approve: boolean;
  checkerUsername: string;
  checkerRole: Role;
  note?: string;
}): LimitOverrideRequest {
  const req = requests.find((r) => r.id === input.requestId);
  if (!req) {
    throw new MakerCheckerError("NOT_FOUND", `override request ${input.requestId} not found`);
  }
  if (req.status !== "PENDING") {
    throw new MakerCheckerError(
      "ALREADY_DECIDED",
      `override request ${req.id} already ${req.status}`
    );
  }
  // Core maker-checker rule #1: the checker must hold an approval-eligible
  // role. RISK always can; OPS can approve TRADER-raised requests but not
  // its own.
  if (input.checkerRole !== "RISK" && input.checkerRole !== "OPS") {
    throw new MakerCheckerError(
      "FORBIDDEN_CHECKER",
      `role ${input.checkerRole} cannot approve or reject limit overrides`
    );
  }
  // Core maker-checker rule #2: four-eyes — the checker can never be the
  // maker, regardless of role. This is the rule the resume line depends on
  // and the one tests/unit/makerChecker.test.ts asserts directly.
  if (input.checkerUsername === req.makerUsername) {
    throw new MakerCheckerError(
      "SELF_APPROVAL",
      "a user cannot approve or reject their own override request"
    );
  }

  req.status = input.approve ? "APPROVED" : "REJECTED";
  req.checkerUsername = input.checkerUsername;
  req.checkerRole = input.checkerRole;
  req.checkerNote = input.note ?? null;
  req.decidedAt = Date.now();

  audit.push({
    id: `AUD-${audit.length + 1}`,
    requestId: req.id,
    action: input.approve ? "APPROVED" : "REJECTED",
    actorUsername: input.checkerUsername,
    actorRole: input.checkerRole,
    detail: input.note ? `${req.status.toLowerCase()}: ${input.note}` : req.status,
    ts: req.decidedAt,
  });
  return req;
}

// Test-only reset so unit tests don't leak state across cases.
export function __resetForTests() {
  requests.length = 0;
  audit.length = 0;
  store.seq = 0;
}
