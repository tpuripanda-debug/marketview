// Marketview feed server — simulates a market data + OMS feed over a raw
// WebSocket server. No external infra: pure Node + `ws`. Deterministic by
// SEED so a demo run is reproducible frame for frame.
//
// Run: tsx server/feed-server.ts   (or `npm run dev:feed`)
// Env: PORT (default 4001), SEED (default 42), ROWS (default 50000),
//      TICK_MS (default 50), EVENTS_PER_TICK (default 140)

import { WebSocketServer, WebSocket } from "ws";
import { SeededRandom } from "./rng";
import {
  SYMBOLS,
  DESKS,
  VENUES,
  TRADERS,
  type OrderRow,
  type OrderStatus,
  type Side,
  type FeedMessage,
  type DepthSnapshot,
  type DepthLevel,
} from "./types";

const PORT = Number(process.env.PORT ?? 4001);
const SEED = Number(process.env.SEED ?? 42);
const ROWS = Number(process.env.ROWS ?? 50_000);
const TICK_MS = Number(process.env.TICK_MS ?? 50);
const EVENTS_PER_TICK = Number(process.env.EVENTS_PER_TICK ?? 140);

const rng = new SeededRandom(SEED);

// ---------------------------------------------------------------------------
// Reference prices + depth books
// ---------------------------------------------------------------------------

const refPrice = new Map<string, number>();
for (const s of SYMBOLS) refPrice.set(s, rng.range(20, 900));

interface Book {
  bids: Map<number, number>; // price(cents) -> size
  asks: Map<number, number>;
  lastTrade: { price: number; side: Side; qty: number } | null;
  seq: number;
}
const books = new Map<string, Book>();
const tickSize = 0.01;

function priceKey(p: number) {
  return Math.round(p / tickSize);
}

function initBook(symbol: string): Book {
  const mid = refPrice.get(symbol)!;
  const bids = new Map<number, number>();
  const asks = new Map<number, number>();
  for (let i = 1; i <= 15; i++) {
    bids.set(priceKey(mid - i * tickSize * rng.int(1, 4)), rng.int(100, 5000));
    asks.set(priceKey(mid + i * tickSize * rng.int(1, 4)), rng.int(100, 5000));
  }
  return { bids, asks, lastTrade: null, seq: 0 };
}
for (const s of SYMBOLS) books.set(s, initBook(s));

function bookLevels(book: Book, side: "bids" | "asks", n = 15): DepthLevel[] {
  const entries = [...book[side].entries()];
  entries.sort((a, b) => (side === "bids" ? b[0] - a[0] : a[0] - b[0]));
  return entries.slice(0, n).map(([pk, size]) => ({ price: pk * tickSize, size }));
}

// ---------------------------------------------------------------------------
// Blotter — 50k+ live order rows
// ---------------------------------------------------------------------------

const STATUSES: OrderStatus[] = ["NEW", "PARTIAL", "FILLED", "CANCELLED", "REJECTED"];

function makeOrder(seq: number): OrderRow {
  const symbol = rng.pick([...SYMBOLS]);
  const side: Side = rng.bool() ? "BUY" : "SELL";
  const price = Number((refPrice.get(symbol)! * rng.range(0.97, 1.03)).toFixed(2));
  const qty = rng.int(100, 20000);
  const filledQty = rng.bool(0.4) ? rng.int(0, qty) : 0;
  const status: OrderStatus =
    filledQty === 0 ? "NEW" : filledQty >= qty ? "FILLED" : "PARTIAL";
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

const blotter: OrderRow[] = new Array(ROWS);
for (let i = 0; i < ROWS; i++) blotter[i] = makeOrder(i);

// ---------------------------------------------------------------------------
// Positions & P&L per desk/symbol
// ---------------------------------------------------------------------------

interface PositionState {
  desk: string;
  symbol: string;
  netQty: number;
  avgPrice: number;
  markPrice: number;
  realizedPnl: number;
  unrealizedPnl: number;
}
const positions = new Map<string, PositionState>();
function posKey(desk: string, symbol: string) {
  return `${desk}:${symbol}`;
}
for (const d of DESKS) {
  for (const s of SYMBOLS) {
    if (rng.bool(0.6)) {
      const netQty = rng.int(-50000, 50000);
      const avgPrice = refPrice.get(s)!;
      positions.set(posKey(d.id, s), {
        desk: d.id,
        symbol: s,
        netQty,
        avgPrice,
        markPrice: avgPrice,
        realizedPnl: rng.range(-50000, 50000),
        unrealizedPnl: 0,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// WebSocket server
// ---------------------------------------------------------------------------

const wss = new WebSocketServer({ port: PORT });
console.log(
  `[feed] marketview feed server listening on ws://localhost:${PORT} seed=${SEED} rows=${ROWS}`
);

function sendSnapshot(ws: WebSocket) {
  const hello: FeedMessage = {
    type: "hello",
    symbols: [...SYMBOLS],
    desks: DESKS,
    seed: SEED,
    serverTime: Date.now(),
  } as any;
  ws.send(JSON.stringify(hello));

  // Chunk the 50k-row blotter snapshot so we never block the event loop or
  // send one enormous frame.
  const CHUNK = 2000;
  for (let i = 0; i < blotter.length; i += CHUNK) {
    const chunk = blotter.slice(i, i + CHUNK);
    ws.send(
      JSON.stringify({
        type: "blotter_snapshot_chunk",
        rows: chunk,
        done: i + CHUNK >= blotter.length,
      })
    );
  }

  for (const symbol of SYMBOLS) {
    const book = books.get(symbol)!;
    const snap: DepthSnapshot = {
      type: "depth_snapshot",
      symbol,
      bids: bookLevels(book, "bids"),
      asks: bookLevels(book, "asks"),
      lastTrade: book.lastTrade,
      seq: book.seq,
      ts: Date.now(),
    };
    ws.send(JSON.stringify(snap));
  }

  ws.send(
    JSON.stringify({
      type: "position_snapshot",
      positions: [...positions.values()],
    })
  );
}

wss.on("connection", (ws) => {
  console.log("[feed] client connected");
  sendSnapshot(ws);
  ws.on("close", () => console.log("[feed] client disconnected"));
});

// ---------------------------------------------------------------------------
// Tick loop — batches EVENTS_PER_TICK simulated events into one WS frame.
// This is the "high message rate" the client's rAF-coalesced store absorbs.
// ---------------------------------------------------------------------------

function jitterBook(symbol: string) {
  const book = books.get(symbol)!;
  const mid = refPrice.get(symbol)!;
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
    events.push({
      type: "depth_delta",
      symbol,
      side,
      price: k * tickSize,
      size: newSize,
      seq: book.seq,
      ts: Date.now(),
    });
  } else {
    const drift = rng.gaussian(0, 0.02);
    const newMid = mid + drift;
    refPrice.set(symbol, newMid);
    const pk = priceKey(side === "BUY" ? newMid - tickSize : newMid + tickSize);
    levels.set(pk, rng.int(100, 6000));
    book.seq++;
    events.push({
      type: "depth_delta",
      symbol,
      side,
      price: pk * tickSize,
      size: levels.get(pk)!,
      seq: book.seq,
      ts: Date.now(),
    });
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

function mutateOrder(): FeedMessage {
  const idx = rng.int(0, blotter.length - 1);
  const row = blotter[idx];
  const now = Date.now();
  if (row.status === "NEW" || row.status === "PARTIAL") {
    const fillQty = Math.min(row.qty - row.filledQty, rng.int(50, 3000));
    row.filledQty += fillQty;
    row.avgFillPrice = Number(
      (
        (row.avgFillPrice * (row.filledQty - fillQty) + row.price * fillQty) /
        Math.max(row.filledQty, 1)
      ).toFixed(2)
    );
    row.status = row.filledQty >= row.qty ? "FILLED" : "PARTIAL";
    row.updatedAt = now;
  } else {
    // recycle a terminal-state order into a fresh one to keep the feed live
    blotter[idx] = makeOrder(row.seq);
  }
  return { type: "order_event", order: blotter[idx], ts: now };
}

function updatePosition(): FeedMessage {
  const p = rng.pick([...positions.values()]);
  const mark = refPrice.get(p.symbol) ?? p.avgPrice;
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

let tickCount = 0;
setInterval(() => {
  tickCount++;
  const batch: FeedMessage[] = [];
  for (let i = 0; i < EVENTS_PER_TICK; i++) {
    const r = rng.next();
    if (r < 0.55) {
      const symbol = rng.pick([...SYMBOLS]);
      batch.push(...jitterBook(symbol));
    } else if (r < 0.9) {
      batch.push(mutateOrder());
    } else {
      batch.push(updatePosition());
    }
  }
  const frame = JSON.stringify({ type: "batch", ts: Date.now(), events: batch });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) client.send(frame);
  }
  if (tickCount % 200 === 0) {
    console.log(
      `[feed] tick ${tickCount} clients=${wss.clients.size} events/tick=${EVENTS_PER_TICK}`
    );
  }
}, TICK_MS);
