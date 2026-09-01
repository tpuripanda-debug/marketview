// Shared wire-format types between the feed server and the client store.
// Kept dependency-free (no next/react imports) so the feed server can be
// run standalone under tsx.

export type Side = "BUY" | "SELL";
export type OrderStatus =
  | "NEW"
  | "PARTIAL"
  | "FILLED"
  | "CANCELLED"
  | "REJECTED";

export interface Desk {
  id: string;
  name: string;
}

export interface OrderRow {
  id: string;
  seq: number;
  symbol: string;
  side: Side;
  status: OrderStatus;
  qty: number;
  filledQty: number;
  price: number;
  avgFillPrice: number;
  trader: string;
  desk: string;
  venue: string;
  createdAt: number;
  updatedAt: number;
}

export interface DepthLevel {
  price: number;
  size: number;
}

export interface DepthSnapshot {
  type: "depth_snapshot";
  symbol: string;
  bids: DepthLevel[];
  asks: DepthLevel[];
  lastTrade: { price: number; side: Side; qty: number } | null;
  seq: number;
  ts: number;
}

export interface DepthDelta {
  type: "depth_delta";
  symbol: string;
  side: Side;
  price: number;
  size: number; // 0 == remove level
  seq: number;
  ts: number;
}

export interface OrderEvent {
  type: "order_event";
  order: OrderRow;
  ts: number;
}

export interface ExecutionEvent {
  type: "execution";
  orderId: string;
  symbol: string;
  side: Side;
  price: number;
  qty: number;
  desk: string;
  ts: number;
}

export interface PositionUpdate {
  type: "position_update";
  desk: string;
  symbol: string;
  netQty: number;
  avgPrice: number;
  markPrice: number;
  realizedPnl: number;
  unrealizedPnl: number;
  ts: number;
}

export interface HelloMessage {
  type: "hello";
  symbols: string[];
  desks: Desk[];
  seed: number;
  serverTime: number;
}

export type FeedMessage =
  | HelloMessage
  | DepthSnapshot
  | DepthDelta
  | OrderEvent
  | ExecutionEvent
  | PositionUpdate;

export const SYMBOLS = [
  "AAPL",
  "MSFT",
  "GOOGL",
  "AMZN",
  "NVDA",
  "META",
  "TSLA",
  "JPM",
  "GS",
  "BAC",
  "XOM",
  "CVX",
  "V",
  "MA",
  "UNH",
  "HD",
  "PG",
  "KO",
  "PEP",
  "WMT",
] as const;

export const DESKS: Desk[] = [
  { id: "eq-cash", name: "Equity Cash" },
  { id: "eq-deriv", name: "Equity Derivatives" },
  { id: "macro", name: "Macro" },
  { id: "credit", name: "Credit" },
];

export const VENUES = ["NYSE", "NASDAQ", "ARCA", "BATS", "IEX"];

export const TRADERS = [
  "j.reyes",
  "m.okafor",
  "s.lindqvist",
  "a.patel",
  "k.tanaka",
  "r.moreau",
];
