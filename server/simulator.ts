// Market + OMS simulator, transport-agnostic. Produces the exact same JSON
// frames whether it runs inside the Node WebSocket server
// (server/feed-server.ts) or inside a browser Web Worker
// (lib/feed.worker.ts, used by the hosted demo where no long-lived socket
// server is available). Deterministic by seed: same seed, same sequence.

import { SeededRandom } from "./rng";
import {
  SYMBOLS,
  DESKS,
  VENUES,
  TRADERS,
  type OrderRow,
  type Side,
  type FeedMessage,
  type DepthSnapshot,
  type DepthLevel,
} from "./types";

export interface SimulatorOptions {
  seed: number;
  rows: number;
  eventsPerTick: number;
}

interface Book {
  bids: Map<number, number>; // price(cents) -> size
  asks: Map<number, number>;
  lastTrade: { price: number; side: Side; qty: number } | null;
  seq: number;
}

interface PositionState {
  desk: string;
  symbol: string;
  netQty: number;
  avgPrice: number;
  markPrice: number;
  realizedPnl: number;
  unrealizedPnl: number;
}

const TICK_SIZE = 0.01;
const priceKey = (p: number) => Math.round(p / TICK_SIZE);

export class MarketSimulator {
  private rng: SeededRandom;
  private refPrice = new Map<string, number>();
  private books = new Map<string, Book>();
  private blotter: OrderRow[];
  private positions = new Map<string, PositionState>();

  constructor(private opts: SimulatorOptions) {
    const rng = (this.rng = new SeededRandom(opts.seed));

    for (const s of SYMBOLS) this.refPrice.set(s, rng.range(20, 900));
    for (const s of SYMBOLS) this.books.set(s, this.initBook(s));

    this.blotter = new Array(opts.rows);
    for (let i = 0; i < opts.rows; i++) this.blotter[i] = this.makeOrder(i);

    for (const d of DESKS) {
      for (const s of SYMBOLS) {
        if (rng.bool(0.6)) {
          const avgPrice = this.refPrice.get(s)!;
          this.positions.set(`${d.id}:${s}`, {
            desk: d.id,
            symbol: s,
            netQty: rng.int(-50000, 50000),
            avgPrice,
            markPrice: avgPrice,
            realizedPnl: rng.range(-50000, 50000),
            unrealizedPnl: 0,
          });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Snapshot sent to a newly connected client, as a list of JSON frames.
  // The 50k-row blotter is chunked so no single frame is enormous.
  // -------------------------------------------------------------------------
  snapshotFrames(): string[] {
    const frames: string[] = [];
    frames.push(
      JSON.stringify({
        type: "hello",
        symbols: [...SYMBOLS],
        desks: DESKS,
        seed: this.opts.seed,
        serverTime: Date.now(),
      })
    );

    const CHUNK = 2000;
    for (let i = 0; i < this.blotter.length; i += CHUNK) {
      frames.push(
        JSON.stringify({
          type: "blotter_snapshot_chunk",
          rows: this.blotter.slice(i, i + CHUNK),
          done: i + CHUNK >= this.blotter.length,
        })
      );
    }

    for (const symbol of SYMBOLS) {
      const book = this.books.get(symbol)!;
      const snap: DepthSnapshot = {
        type: "depth_snapshot",
        symbol,
        bids: this.bookLevels(book, "bids"),
        asks: this.bookLevels(book, "asks"),
        lastTrade: book.lastTrade,
        seq: book.seq,
        ts: Date.now(),
      };
      frames.push(JSON.stringify(snap));
    }

    frames.push(
      JSON.stringify({ type: "position_snapshot", positions: [...this.positions.values()] })
    );
    return frames;
  }

  // -------------------------------------------------------------------------
  // One tick: eventsPerTick simulated events batched into a single frame.
  // -------------------------------------------------------------------------
  tickFrame(): string {
    const rng = this.rng;
    const batch: FeedMessage[] = [];
    for (let i = 0; i < this.opts.eventsPerTick; i++) {
      const r = rng.next();
      if (r < 0.55) batch.push(...this.jitterBook(rng.pick([...SYMBOLS])));
      else if (r < 0.9) batch.push(this.mutateOrder());
      else batch.push(this.updatePosition());
    }
    return JSON.stringify({ type: "batch", ts: Date.now(), events: batch });
  }

  // -------------------------------------------------------------------------
  // internals
  // -------------------------------------------------------------------------
  private initBook(symbol: string): Book {
    const rng = this.rng;
    const mid = this.refPrice.get(symbol)!;
    const bids = new Map<number, number>();
    const asks = new Map<number, number>();
    for (let i = 1; i <= 15; i++) {
      bids.set(priceKey(mid - i * TICK_SIZE * rng.int(1, 4)), rng.int(100, 5000));
      asks.set(priceKey(mid + i * TICK_SIZE * rng.int(1, 4)), rng.int(100, 5000));
    }
    return { bids, asks, lastTrade: null, seq: 0 };
  }

  private bookLevels(book: Book, side: "bids" | "asks", n = 15): DepthLevel[] {
    const entries = [...book[side].entries()];
    entries.sort((a, b) => (side === "bids" ? b[0] - a[0] : a[0] - b[0]));
    return entries.slice(0, n).map(([pk, size]) => ({ price: pk * TICK_SIZE, size }));
  }

  private makeOrder(seq: number): OrderRow {
    const rng = this.rng;
    const symbol = rng.pick([...SYMBOLS]);
    const side: Side = rng.bool() ? "BUY" : "SELL";
    const price = Number((this.refPrice.get(symbol)! * rng.range(0.97, 1.03)).toFixed(2));
    const qty = rng.int(100, 20000);
    const filledQty = rng.bool(0.4) ? rng.int(0, qty) : 0;
    const status = filledQty === 0 ? "NEW" : filledQty >= qty ? "FILLED" : "PARTIAL";
    const now = Date.now();
    return {
      id: `ORD-${seq.toString(36).toUpperCase()}`,
      seq,
      symbol,
      side,
      status,
      qty,
      filledQty,
      price,
      avgFillPrice: filledQty > 0 ? price : 0,
      trader: rng.pick(TRADERS),
      desk: rng.pick(DESKS).id,
      venue: rng.pick(VENUES),
      createdAt: now,
      updatedAt: now,
    };
  }

  private jitterBook(symbol: string): FeedMessage[] {
    const rng = this.rng;
    const book = this.books.get(symbol)!;
    const mid = this.refPrice.get(symbol)!;
    const events: FeedMessage[] = [];
    const side: Side = rng.bool() ? "BUY" : "SELL";
    const levels = side === "BUY" ? book.bids : book.asks;
    const keys = [...levels.keys()];
    if (keys.length && rng.bool(0.7)) {
      const k = rng.pick(keys);
      const remove = rng.bool(0.15);
      const newSize = remove ? 0 : rng.int(50, 8000);
      if (remove) levels.delete(k);
      else levels.set(k, newSize);
      book.seq++;
      events.push({ type: "depth_delta", symbol, side, price: k * TICK_SIZE, size: newSize, seq: book.seq, ts: Date.now() });
    } else {
      const newMid = mid + rng.gaussian(0, 0.02);
      this.refPrice.set(symbol, newMid);
      const pk = priceKey(side === "BUY" ? newMid - TICK_SIZE : newMid + TICK_SIZE);
      levels.set(pk, rng.int(100, 6000));
      book.seq++;
      events.push({ type: "depth_delta", symbol, side, price: pk * TICK_SIZE, size: levels.get(pk)!, seq: book.seq, ts: Date.now() });
    }

    if (rng.bool(0.08)) {
      const tradeSide: Side = rng.bool() ? "BUY" : "SELL";
      const qty = rng.int(50, 4000);
      book.lastTrade = { price: mid, side: tradeSide, qty };
      events.push({
        type: "execution",
        orderId: `MKT-${book.seq}`,
        symbol,
        side: tradeSide,
        price: mid,
        qty,
        desk: rng.pick(DESKS).id,
        ts: Date.now(),
      });
    }
    return events;
  }

  private mutateOrder(): FeedMessage {
    const rng = this.rng;
    const idx = rng.int(0, this.blotter.length - 1);
    const row = this.blotter[idx];
    const now = Date.now();
    if (row.status === "NEW" || row.status === "PARTIAL") {
      const fillQty = Math.min(row.qty - row.filledQty, rng.int(50, 3000));
      row.filledQty += fillQty;
      row.avgFillPrice = Number(
        ((row.avgFillPrice * (row.filledQty - fillQty) + row.price * fillQty) / Math.max(row.filledQty, 1)).toFixed(2)
      );
      row.status = row.filledQty >= row.qty ? "FILLED" : "PARTIAL";
      row.updatedAt = now;
    } else {
      // recycle a terminal-state order into a fresh one to keep the feed live
      this.blotter[idx] = this.makeOrder(row.seq);
    }
    return { type: "order_event", order: this.blotter[idx], ts: now };
  }

  private updatePosition(): FeedMessage {
    const p = this.rng.pick([...this.positions.values()]);
    const mark = this.refPrice.get(p.symbol) ?? p.avgPrice;
    p.markPrice = mark;
    p.unrealizedPnl = Number(((mark - p.avgPrice) * p.netQty).toFixed(2));
    return {
      type: "position_update",
      desk: p.desk,
      symbol: p.symbol,
      netQty: p.netQty,
      avgPrice: p.avgPrice,
      markPrice: p.markPrice,
      realizedPnl: p.realizedPnl,
      unrealizedPnl: p.unrealizedPnl,
      ts: Date.now(),
    };
  }
}
