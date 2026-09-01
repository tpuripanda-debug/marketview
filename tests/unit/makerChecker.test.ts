import { describe, it, expect, beforeEach } from "vitest";
import {
  createOverrideRequest,
  decideOverrideRequest,
  listAudit,
  listRequests,
  MakerCheckerError,
  __resetForTests,
} from "@/lib/makerChecker";

const maker = { desk: "eq-cash", symbol: "AAPL", currentLimit: 3_000_000, requestedLimit: 5_000_000 };

describe("maker-checker: limit override flow", () => {
  beforeEach(() => __resetForTests());

  it("creates a pending request from an eligible maker", () => {
    const req = createOverrideRequest({
      ...maker,
      reason: "desk needs more headroom for earnings week",
      makerUsername: "j.reyes",
      makerRole: "TRADER",
    });
    expect(req.status).toBe("PENDING");
    expect(req.makerUsername).toBe("j.reyes");
    expect(listRequests()).toHaveLength(1);
    expect(listAudit()).toHaveLength(1);
    expect(listAudit()[0].action).toBe("CREATED");
  });

  it("rejects a maker who is not TRADER or OPS", () => {
    expect(() =>
      createOverrideRequest({
        ...maker,
        reason: "trying to self-serve",
        makerUsername: "s.lindqvist",
        makerRole: "RISK",
      })
    ).toThrow(MakerCheckerError);
  });

  it("rejects a request with an insubstantial reason", () => {
    expect(() =>
      createOverrideRequest({ ...maker, reason: "why not", makerUsername: "j.reyes", makerRole: "TRADER" })
    ).toThrow(/reason/);
  });

  it("THE CORE RULE: a user cannot approve their own request", () => {
    const req = createOverrideRequest({
      ...maker,
      reason: "desk needs more headroom for earnings week",
      makerUsername: "j.reyes",
      makerRole: "TRADER",
    });

    expect(() =>
      decideOverrideRequest({
        requestId: req.id,
        approve: true,
        checkerUsername: "j.reyes", // same as maker
        checkerRole: "RISK", // even with an eligible role
      })
    ).toThrow(MakerCheckerError);

    try {
      decideOverrideRequest({
        requestId: req.id,
        approve: true,
        checkerUsername: "j.reyes",
        checkerRole: "RISK",
      });
    } catch (e) {
      expect((e as MakerCheckerError).code).toBe("SELF_APPROVAL");
    }

    // request must still be pending — the rejected self-approval attempt
    // must not have mutated state
    expect(listRequests()[0].status).toBe("PENDING");
  });

  it("allows a different eligible user to approve", () => {
    const req = createOverrideRequest({
      ...maker,
      reason: "desk needs more headroom for earnings week",
      makerUsername: "j.reyes",
      makerRole: "TRADER",
    });
    const decided = decideOverrideRequest({
      requestId: req.id,
      approve: true,
      checkerUsername: "s.lindqvist",
      checkerRole: "RISK",
    });
    expect(decided.status).toBe("APPROVED");
    expect(decided.checkerUsername).toBe("s.lindqvist");
    const auditActions = listAudit().map((a) => a.action);
    expect(auditActions).toContain("APPROVED");
  });

  it("rejects a checker without an approval-eligible role", () => {
    const req = createOverrideRequest({
      ...maker,
      reason: "desk needs more headroom for earnings week",
      makerUsername: "j.reyes",
      makerRole: "TRADER",
    });
    expect(() =>
      decideOverrideRequest({
        requestId: req.id,
        approve: true,
        checkerUsername: "m.okafor2",
        checkerRole: "TRADER",
      })
    ).toThrow(/cannot approve/);
  });

  it("cannot decide an already-decided request twice", () => {
    const req = createOverrideRequest({
      ...maker,
      reason: "desk needs more headroom for earnings week",
      makerUsername: "j.reyes",
      makerRole: "TRADER",
    });
    decideOverrideRequest({
      requestId: req.id,
      approve: false,
      checkerUsername: "m.okafor",
      checkerRole: "OPS",
    });
    expect(() =>
      decideOverrideRequest({
        requestId: req.id,
        approve: true,
        checkerUsername: "s.lindqvist",
        checkerRole: "RISK",
      })
    ).toThrow(/already/);
  });

  it("OPS can raise a request and a different OPS/RISK user can approve it, but not the same OPS user", () => {
    const req = createOverrideRequest({
      ...maker,
      reason: "ops raising on behalf of desk request",
      makerUsername: "m.okafor",
      makerRole: "OPS",
    });
    expect(() =>
      decideOverrideRequest({
        requestId: req.id,
        approve: true,
        checkerUsername: "m.okafor",
        checkerRole: "OPS",
      })
    ).toThrow(MakerCheckerError);

    const decided = decideOverrideRequest({
      requestId: req.id,
      approve: true,
      checkerUsername: "s.lindqvist",
      checkerRole: "RISK",
    });
    expect(decided.status).toBe("APPROVED");
  });
});
