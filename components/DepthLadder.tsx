"use client";
import { useEffect, useState } from "react";
import { engine } from "@/lib/engine";
import { useAppStore } from "@/lib/store";
import { SYMBOLS } from "@/server/types";
import { clsx } from "clsx";

interface LadderRow {
  price: number;
  size: number;
}

function readBook(symbol: string) {
  const book = engine.depth.get(symbol);
  if (!book) return { bids: [] as LadderRow[], asks: [] as LadderRow[], lastTrade: null, maxSize: 1 };
  const bids = [...book.bids.entries()]
    .sort((a, b) => b[0] - a[0])
    .slice(0, 15)
    .map(([k, size]) => ({ price: k / 100, size }));
  const asks = [...book.asks.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(0, 15)
    .map(([k, size]) => ({ price: k / 100, size }));
  const maxSize = Math.max(1, ...bids.map((b) => b.size), ...asks.map((a) => a.size));
  return { bids, asks, lastTrade: book.lastTrade, maxSize };
}

export function DepthLadder() {
  const activeSymbol = useAppStore((s) => s.activeSymbol);
  const setActiveSymbol = useAppStore((s) => s.setActiveSymbol);
  const [book, setBook] = useState(() => readBook(activeSymbol));

  useEffect(() => {
    setBook(readBook(activeSymbol));
    const unsub = engine.onFrame((_dirty, touched) => {
      if (touched.has(activeSymbol)) setBook(readBook(activeSymbol));
    });
    const unsubStructural = engine.onStructural(() => setBook(readBook(activeSymbol)));
    return () => {
      unsub();
      unsubStructural();
    };
  }, [activeSymbol]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-term-border bg-term-panel px-3 py-2">
        {SYMBOLS.map((s) => (
          <button
            key={s}
            onClick={() => setActiveSymbol(s)}
            className={clsx(
              "border px-2 py-1 font-mono text-xxs",
              s === activeSymbol
                ? "border-term-accent bg-term-accent/10 text-term-accent"
                : "border-term-border2 text-term-dim hover:text-term-text"
            )}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between border-b border-term-border px-3 py-2 font-mono text-xs">
        <span className="text-term-dim">DEPTH OF BOOK</span>
        <span className="font-semibold text-term-text">{activeSymbol}</span>
        {book.lastTrade && (
          <span className={book.lastTrade.side === "BUY" ? "text-term-up" : "text-term-down"}>
            LAST {book.lastTrade.price.toFixed(2)} &times; {book.lastTrade.qty.toLocaleString()}
          </span>
        )}
      </div>

      <div className="grid flex-1 grid-cols-2 gap-px overflow-auto bg-term-border">
        <div className="bg-term-bg">
          <div className="grid grid-cols-2 border-b border-term-border bg-term-panel2 px-2 py-1 font-mono text-xxs text-term-dim">
            <span>SIZE</span>
            <span className="text-right">BID</span>
          </div>
          {book.bids.map((lvl) => (
            <div key={lvl.price} className="relative grid grid-cols-2 px-2 py-1 font-mono text-xs">
              <div
                className="absolute inset-y-0 right-0 bg-term-updim"
                style={{ width: `${(lvl.size / book.maxSize) * 100}%` }}
              />
              <span className="relative z-10 tabular-nums text-term-dim">{lvl.size.toLocaleString()}</span>
              <span className="relative z-10 text-right tabular-nums text-term-up">{lvl.price.toFixed(2)}</span>
            </div>
          ))}
        </div>
        <div className="bg-term-bg">
          <div className="grid grid-cols-2 border-b border-term-border bg-term-panel2 px-2 py-1 font-mono text-xxs text-term-dim">
            <span>ASK</span>
            <span className="text-right">SIZE</span>
          </div>
          {book.asks.map((lvl) => (
            <div key={lvl.price} className="relative grid grid-cols-2 px-2 py-1 font-mono text-xs">
              <div
                className="absolute inset-y-0 left-0 bg-term-downdim"
                style={{ width: `${(lvl.size / book.maxSize) * 100}%` }}
              />
              <span className="relative z-10 tabular-nums text-term-down">{lvl.price.toFixed(2)}</span>
              <span className="relative z-10 text-right tabular-nums text-term-dim">{lvl.size.toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
