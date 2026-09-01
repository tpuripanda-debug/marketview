// The blotter data engine — the piece the "60fps on 50,000 continuously
// updating rows" claim rests on.
//
// Design, and why it's not just a React store:
//  1. The WS client pushes every inbound message onto a plain array queue
//     (`pendingEvents`), synchronously, with no React involved at all.
//  2. A single requestAnimationFrame loop drains that queue ONCE PER FRAME
//     and applies mutations directly to plain Maps (`rows`). At the feed's
//     default rate (~2800 events/sec) that is one JS object mutation pass
//     per frame, not one React commit per message — the thing that would
//     otherwise blow the frame budget.
//  3. Visible blotter rows register their DOM cell nodes with the engine
//     when the virtualizer mounts them (`registerRow`). On each rAF flush,
//     changed rows that are currently on-screen get their text nodes
//     written directly (`el.textContent = ...`) and a flash class toggled —
//     no React re-render, no reconciliation, for the hot path.
//  4. React only re-renders when the *visible window* changes (scrolling —
//     owned by @tanstack/react-virtual) or on the low-frequency structural
//     events (sort, filter, connect/disconnect) via a small zustand slice.
//
// This is a genuine, if simplified, version of the pattern real
// low-latency trading UIs use (imperative hot path, declarative shell).

import type { DepthDelta, DepthSnapshot, FeedMessage, OrderRow, PositionUpdate } from "@/server/types";

export interface RowEls {
  status: HTMLElement;
  qty: HTMLElement;
  filled: HTMLElement;
  price: HTMLElement;
  avgFill: HTMLElement;
  updated: HTMLElement;
  row: HTMLElement;
}

type FrameListener = (dirtyRowIds: Set<string>, touchedSymbols: Set<string>) => void;
type StructuralListener = () => void;

class MarketEngine {
  rows = new Map<string, OrderRow>();
  rowOrder: string[] = [];
  depth = new Map<
    string,
    { bids: Map<number, number>; asks: Map<number, number>; lastTrade: DepthSnapshot["lastTrade"]; seq: number }
  >();
  positions = new Map<string, PositionUpdate>();

  private pending: FeedMessage[] = [];
  private snapshotBuffer: OrderRow[] = [];
  private domRefs = new Map<string, RowEls>();
  private frameListeners = new Set<FrameListener>();
  private structuralListeners = new Set<StructuralListener>();
  private rafHandle: number | null = null;
  private lastFlushDirty = 0;
  private eventsThisSecond = 0;
  private eventRate = 0;
  private lastRateSample = performance.now();

  connected = false;

  // ---- ingestion (called from the WS onmessage handler, off the render path)
  ingest(msg: any) {
    if (msg.type === "batch") {
      this.pending.push(...msg.events);
      this.eventsThisSecond += msg.events.length;
      return;
    }
    if (msg.type === "blotter_snapshot_chunk") {
      for (const row of msg.rows as OrderRow[]) {
        this.rows.set(row.id, row);
        this.rowOrder.push(row.id);
      }
      if (msg.done) this.notifyStructural();
      return;
    }
    if (msg.type === "depth_snapshot") {
      const snap = msg as DepthSnapshot;
      this.depth.set(snap.symbol, {
        bids: new Map(snap.bids.map((l) => [Math.round(l.price * 100), l.size])),
        asks: new Map(snap.asks.map((l) => [Math.round(l.price * 100), l.size])),
        lastTrade: snap.lastTrade,
        seq: snap.seq,
      });
      this.notifyStructural();
      return;
    }
    if (msg.type === "position_snapshot") {
      for (const p of msg.positions) this.positions.set(`${p.desk}:${p.symbol}`, p);
      this.notifyStructural();
      return;
    }
    this.pending.push(msg);
    this.eventsThisSecond += 1;
  }

  // ---- rAF-coalesced flush ----------------------------------------------
  start() {
    if (this.rafHandle != null) return;
    const loop = () => {
      this.flush();
      const now = performance.now();
      if (now - this.lastRateSample >= 1000) {
        this.eventRate = this.eventsThisSecond;
        this.eventsThisSecond = 0;
        this.lastRateSample = now;
      }
      this.rafHandle = requestAnimationFrame(loop);
    };
    this.rafHandle = requestAnimationFrame(loop);
  }

  stop() {
    if (this.rafHandle != null) cancelAnimationFrame(this.rafHandle);
    this.rafHandle = null;
  }

  getEventRate() {
    return this.eventRate;
  }

  // Not private: tests/unit/engine.test.ts drives this directly instead of
  // faking requestAnimationFrame, so the coalescing logic is exercised
  // exactly as the rAF loop calls it in the browser.
  flush() {
    if (this.pending.length === 0) return;
    const batch = this.pending;
    this.pending = [];
    const dirty = new Set<string>();
    const touchedSymbols = new Set<string>();

    for (const msg of batch) {
      switch (msg.type) {
        case "order_event": {
          this.rows.set(msg.order.id, msg.order);
          dirty.add(msg.order.id);
          break;
        }
        case "depth_delta": {
          const d = msg as DepthDelta;
          const book = this.depth.get(d.symbol);
          if (!book) break;
          const side = d.side === "BUY" ? book.bids : book.asks;
          const key = Math.round(d.price * 100);
          if (d.size === 0) side.delete(key);
          else side.set(key, d.size);
          book.seq = d.seq;
          touchedSymbols.add(d.symbol);
          break;
        }
        case "execution": {
          const book = this.depth.get(msg.symbol);
          if (book) book.lastTrade = { price: msg.price, side: msg.side, qty: msg.qty };
          touchedSymbols.add(msg.symbol);
          break;
        }
        case "position_update": {
          const key = `${msg.desk}:${msg.symbol}`;
          this.positions.set(key, msg as PositionUpdate);
          touchedSymbols.add(msg.symbol);
          break;
        }
      }
    }

    this.lastFlushDirty = dirty.size;

    // Hot path: write straight to DOM for any dirty row currently mounted.
    for (const id of dirty) {
      const els = this.domRefs.get(id);
      if (!els) continue;
      this.paintRow(id, els);
    }

    for (const cb of this.frameListeners) cb(dirty, touchedSymbols);
  }

  private paintRow(id: string, els: RowEls) {
    const row = this.rows.get(id);
    if (!row) return;
    const prevFilled = els.filled.textContent;
    els.status.textContent = row.status;
    els.status.dataset.status = row.status;
    els.qty.textContent = row.qty.toLocaleString();
    els.filled.textContent = row.filledQty.toLocaleString();
    els.price.textContent = row.price.toFixed(2);
    els.avgFill.textContent = row.avgFillPrice > 0 ? row.avgFillPrice.toFixed(2) : "-";
    els.updated.textContent = new Date(row.updatedAt).toLocaleTimeString("en-US", { hour12: false });

    if (prevFilled !== null && prevFilled !== els.filled.textContent) {
      els.row.classList.remove("animate-flash-up");
      // force reflow so re-adding the class restarts the CSS animation
      void els.row.offsetWidth;
      els.row.classList.add("animate-flash-up");
    }
  }

  registerRow(id: string, els: RowEls) {
    this.domRefs.set(id, els);
    // paint immediately so a newly-scrolled-into-view row isn't stale until
    // the next dirty event touches it
    if (this.rows.has(id)) this.paintRow(id, els);
  }

  unregisterRow(id: string) {
    this.domRefs.delete(id);
  }

  onFrame(cb: FrameListener) {
    this.frameListeners.add(cb);
    return () => this.frameListeners.delete(cb);
  }

  onStructural(cb: StructuralListener) {
    this.structuralListeners.add(cb);
    return () => this.structuralListeners.delete(cb);
  }

  private notifyStructural() {
    for (const cb of this.structuralListeners) cb();
  }

  reset() {
    this.rows.clear();
    this.rowOrder = [];
    this.depth.clear();
    this.positions.clear();
    this.pending = [];
    this.domRefs.clear();
    this.notifyStructural();
  }
}

export const engine = new MarketEngine();
