import { describe, it, expect, beforeEach } from "vitest";
import { engine } from "@/lib/engine";
import type { OrderRow } from "@/server/types";

function makeRow(id: string, overrides: Partial<OrderRow> = {}): OrderRow {
  return {
    id,
    seq: 1,
    symbol: "AAPL",
    side: "BUY",
    status: "NEW",
    qty: 1000,
    filledQty: 0,
    price: 100,
    avgFillPrice: 0,
    trader: "j.reyes",
    desk: "eq-cash",
    venue: "NYSE",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

function makeRowEls() {
  return {
    row: document.createElement("div"),
    status: document.createElement("div"),
    qty: document.createElement("div"),
    filled: document.createElement("div"),
    price: document.createElement("div"),
    avgFill: document.createElement("div"),
    updated: document.createElement("div"),
  };
}

describe("MarketEngine: rAF-coalesced ingestion", () => {
  beforeEach(() => {
    engine.reset();
  });

  it("does not mutate rows until flush() is called — messages queue, they don't apply per-message", () => {
    engine.ingest({
      type: "batch",
      ts: Date.now(),
      events: [{ type: "order_event", order: makeRow("ORD-1"), ts: Date.now() }],
    });
    expect(engine.rows.has("ORD-1")).toBe(false); // still queued
    engine.flush();
    expect(engine.rows.has("ORD-1")).toBe(true); // applied on flush
  });

  it("coalesces many messages for the same row into one flush", () => {
    engine.ingest({
      type: "batch",
      ts: Date.now(),
      events: [
        { type: "order_event", order: makeRow("ORD-1", { filledQty: 100, status: "PARTIAL" }), ts: Date.now() },
        { type: "order_event", order: makeRow("ORD-1", { filledQty: 500, status: "PARTIAL" }), ts: Date.now() },
        { type: "order_event", order: makeRow("ORD-1", { filledQty: 1000, status: "FILLED" }), ts: Date.now() },
      ],
    });
    let dirtyCount = -1;
    const unsub = engine.onFrame((dirty) => {
      dirtyCount = dirty.size;
    });
    engine.flush();
    unsub();
    // three updates to the SAME row collapse into a single dirty entry for
    // the frame, and the row ends up at its latest state — this is the
    // whole point of coalescing instead of one React commit per message.
    expect(dirtyCount).toBe(1);
    expect(engine.rows.get("ORD-1")?.status).toBe("FILLED");
    expect(engine.rows.get("ORD-1")?.filledQty).toBe(1000);
  });

  it("writes directly to registered DOM refs for a dirty, mounted row (no React needed)", () => {
    engine.rows.set("ORD-9", makeRow("ORD-9"));
    const els = makeRowEls();
    engine.registerRow("ORD-9", els);

    engine.ingest({
      type: "batch",
      ts: Date.now(),
      events: [{ type: "order_event", order: makeRow("ORD-9", { filledQty: 400, status: "PARTIAL" }), ts: Date.now() }],
    });
    engine.flush();

    expect(els.status.textContent).toBe("PARTIAL");
    expect(els.filled.textContent).toBe("400");
  });

  it("does not touch DOM refs for rows that are dirty but not currently mounted (virtualization boundary)", () => {
    const els = makeRowEls();
    engine.registerRow("ORD-VISIBLE", els);

    engine.ingest({
      type: "batch",
      ts: Date.now(),
      events: [{ type: "order_event", order: makeRow("ORD-OFFSCREEN", { filledQty: 999 }), ts: Date.now() }],
    });
    engine.flush();

    // offscreen row updates data, but never touches the visible row's DOM
    expect(engine.rows.get("ORD-OFFSCREEN")?.filledQty).toBe(999);
    expect(els.filled.textContent).toBe(""); // untouched
  });

  it("applies depth deltas and reports touched symbols separately from dirty row ids", () => {
    engine.depth.set("AAPL", { bids: new Map(), asks: new Map(), lastTrade: null, seq: 0 });
    let touched: Set<string> | undefined;
    const unsub = engine.onFrame((_dirty, touchedSymbols) => {
      touched = touchedSymbols;
    });
    engine.ingest({
      type: "batch",
      ts: Date.now(),
      events: [{ type: "depth_delta", symbol: "AAPL", side: "BUY", price: 99.5, size: 200, seq: 1, ts: Date.now() }],
    });
    engine.flush();
    unsub();
    expect(touched?.has("AAPL")).toBe(true);
    expect(engine.depth.get("AAPL")?.bids.get(9950)).toBe(200);
  });

  it("unregisterRow stops direct DOM writes", () => {
    const els = makeRowEls();
    engine.rows.set("ORD-5", makeRow("ORD-5"));
    engine.registerRow("ORD-5", els);
    engine.unregisterRow("ORD-5");

    engine.ingest({
      type: "batch",
      ts: Date.now(),
      events: [{ type: "order_event", order: makeRow("ORD-5", { filledQty: 777 }), ts: Date.now() }],
    });
    engine.flush();
    // registerRow paints once immediately on mount (filledQty: 0 at the
    // time), then unregisterRow was called — the later flush must not
    // touch this DOM node again even though the underlying row did update.
    expect(els.filled.textContent).toBe("0");
    expect(engine.rows.get("ORD-5")?.filledQty).toBe(777); // data still updates
  });
});
