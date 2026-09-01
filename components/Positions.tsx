"use client";
import { useEffect, useState } from "react";
import { engine } from "@/lib/engine";
import { DESKS } from "@/server/types";
import { clsx } from "clsx";

interface Row {
  desk: string;
  symbol: string;
  netQty: number;
  avgPrice: number;
  markPrice: number;
  realizedPnl: number;
  unrealizedPnl: number;
}

function readPositions(): Row[] {
  return [...engine.positions.values()].filter((p) => p.netQty !== 0) as unknown as Row[];
}

function fmtMoney(n: number) {
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function Positions() {
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    setRows(readPositions());
    const unsub = engine.onFrame(() => setRows(readPositions()));
    const unsubStructural = engine.onStructural(() => setRows(readPositions()));
    const interval = setInterval(() => setRows(readPositions()), 500);
    return () => {
      unsub();
      unsubStructural();
      clearInterval(interval);
    };
  }, []);

  const totals = rows.reduce(
    (acc, r) => {
      acc.realized += r.realizedPnl;
      acc.unrealized += r.unrealizedPnl;
      return acc;
    },
    { realized: 0, unrealized: 0 }
  );

  const byDesk = DESKS.map((desk) => ({
    desk,
    rows: rows.filter((r) => r.desk === desk.id),
  }));

  return (
    <div className="flex h-full flex-col overflow-auto">
      <div className="flex items-center gap-6 border-b border-term-border bg-term-panel px-3 py-3 font-mono text-xs">
        <div>
          <div className="text-xxs uppercase text-term-dim">Realized P&amp;L</div>
          <div className={clsx("text-lg font-semibold tabular-nums", totals.realized >= 0 ? "text-term-up" : "text-term-down")}>
            {fmtMoney(totals.realized)}
          </div>
        </div>
        <div>
          <div className="text-xxs uppercase text-term-dim">Unrealized P&amp;L</div>
          <div
            className={clsx(
              "text-lg font-semibold tabular-nums",
              totals.unrealized >= 0 ? "text-term-up" : "text-term-down"
            )}
          >
            {fmtMoney(totals.unrealized)}
          </div>
        </div>
        <div>
          <div className="text-xxs uppercase text-term-dim">Total</div>
          <div
            className={clsx(
              "text-lg font-semibold tabular-nums",
              totals.realized + totals.unrealized >= 0 ? "text-term-up" : "text-term-down"
            )}
          >
            {fmtMoney(totals.realized + totals.unrealized)}
          </div>
        </div>
        <div className="ml-auto font-mono text-xxs text-term-dim">{rows.length} open positions</div>
      </div>

      {byDesk.map(
        ({ desk, rows: deskRows }) =>
          deskRows.length > 0 && (
            <div key={desk.id} className="border-b border-term-border">
              <div className="bg-term-panel2 px-3 py-1.5 font-mono text-xxs font-semibold uppercase tracking-wide text-term-dim">
                {desk.name}
              </div>
              <table className="w-full font-mono text-xs">
                <thead>
                  <tr className="border-b border-term-border text-left text-xxs uppercase text-term-dim">
                    <th className="px-3 py-1 font-normal">Symbol</th>
                    <th className="px-3 py-1 text-right font-normal">Net Qty</th>
                    <th className="px-3 py-1 text-right font-normal">Avg Price</th>
                    <th className="px-3 py-1 text-right font-normal">Mark</th>
                    <th className="px-3 py-1 text-right font-normal">Realized</th>
                    <th className="px-3 py-1 text-right font-normal">Unrealized</th>
                  </tr>
                </thead>
                <tbody>
                  {deskRows.map((r) => (
                    <tr key={r.symbol} className="border-b border-term-border/50 hover:bg-term-panel2">
                      <td className="px-3 py-1 font-semibold">{r.symbol}</td>
                      <td className={clsx("px-3 py-1 text-right tabular-nums", r.netQty >= 0 ? "text-term-up" : "text-term-down")}>
                        {r.netQty.toLocaleString()}
                      </td>
                      <td className="px-3 py-1 text-right tabular-nums text-term-dim">{r.avgPrice.toFixed(2)}</td>
                      <td className="px-3 py-1 text-right tabular-nums">{r.markPrice.toFixed(2)}</td>
                      <td
                        className={clsx(
                          "px-3 py-1 text-right tabular-nums",
                          r.realizedPnl >= 0 ? "text-term-up" : "text-term-down"
                        )}
                      >
                        {fmtMoney(r.realizedPnl)}
                      </td>
                      <td
                        className={clsx(
                          "px-3 py-1 text-right tabular-nums",
                          r.unrealizedPnl >= 0 ? "text-term-up" : "text-term-down"
                        )}
                      >
                        {fmtMoney(r.unrealizedPnl)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
      )}
    </div>
  );
}
