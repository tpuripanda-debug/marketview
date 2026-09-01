"use client";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { engine, type RowEls } from "@/lib/engine";
import { useAppStore, type SortKey } from "@/lib/store";
import type { OrderRow } from "@/server/types";
import { clsx } from "clsx";

const ROW_HEIGHT = 26;

const COLUMNS: { key: SortKey | "trader" | "desk" | "venue" | "id"; label: string; width: string }[] = [
  { key: "id", label: "ORDER ID", width: "120px" },
  { key: "symbol", label: "SYM", width: "70px" },
  { key: "status", label: "STATUS", width: "76px" },
  { key: "qty", label: "QTY", width: "90px" },
  { key: "id", label: "FILLED", width: "90px" }, // filled shares "id" sort placeholder, not sortable directly
  { key: "price", label: "PRICE", width: "90px" },
  { key: "id", label: "AVG FILL", width: "90px" },
  { key: "trader", label: "TRADER", width: "90px" },
  { key: "desk", label: "DESK", width: "100px" },
  { key: "venue", label: "VENUE", width: "70px" },
  { key: "updatedAt", label: "UPDATED", width: "90px" },
];

function sortIds(ids: string[], key: SortKey, dir: "asc" | "desc"): string[] {
  const mult = dir === "asc" ? 1 : -1;
  const withRows = ids.map((id) => engine.rows.get(id)!).filter(Boolean);
  withRows.sort((a, b) => {
    let av: number | string = a[key as keyof OrderRow] as any;
    let bv: number | string = b[key as keyof OrderRow] as any;
    if (typeof av === "string") return av.localeCompare(bv as string) * mult;
    return ((av as number) - (bv as number)) * mult;
  });
  return withRows.map((r) => r.id);
}

export function Blotter() {
  const filter = useAppStore((s) => s.blotterFilter);
  const setFilter = useAppStore((s) => s.setBlotterFilter);
  const sideFilter = useAppStore((s) => s.blotterSideFilter);
  const setSideFilter = useAppStore((s) => s.setBlotterSideFilter);
  const statusFilter = useAppStore((s) => s.blotterStatusFilter);
  const setStatusFilter = useAppStore((s) => s.setBlotterStatusFilter);
  const sortKey = useAppStore((s) => s.sortKey);
  const sortDir = useAppStore((s) => s.sortDir);
  const setSort = useAppStore((s) => s.setSort);
  const eventRate = useAppStore((s) => s.eventRate);

  const [viewIds, setViewIds] = useState<string[]>([]);
  const parentRef = useRef<HTMLDivElement>(null);

  const recompute = useCallback(() => {
    let ids = engine.rowOrder;
    if (filter.trim()) {
      const f = filter.trim().toUpperCase();
      ids = ids.filter((id) => {
        const r = engine.rows.get(id);
        return r && (r.symbol.includes(f) || r.trader.toUpperCase().includes(f) || r.id.includes(f));
      });
    }
    if (sideFilter !== "ALL") {
      ids = ids.filter((id) => engine.rows.get(id)?.side === sideFilter);
    }
    if (statusFilter !== "ALL") {
      ids = ids.filter((id) => engine.rows.get(id)?.status === statusFilter);
    }
    setViewIds(sortIds(ids, sortKey, sortDir));
  }, [filter, sideFilter, statusFilter, sortKey, sortDir]);

  // Recompute the materialized (filtered+sorted) view on control changes and
  // on structural feed events (initial snapshot load). We deliberately do
  // NOT re-sort on every one of the ~2800 events/sec — that would defeat
  // the whole point of the rAF-coalesced hot path. A live 3s refresh keeps
  // filters honest against status transitions without fighting the frame
  // budget; column click / filter edit refresh immediately.
  useEffect(() => {
    recompute();
    const unsub = engine.onStructural(recompute);
    const interval = setInterval(recompute, 3000);
    return () => {
      unsub();
      clearInterval(interval);
    };
  }, [recompute]);

  const virtualizer = useVirtualizer({
    count: viewIds.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
  });

  const virtualRows = virtualizer.getVirtualItems();

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-term-border bg-term-panel px-3 py-2">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="filter symbol / trader / id"
          className="w-56 border border-term-border2 bg-term-bg px-2 py-1 font-mono text-xxs text-term-text placeholder:text-term-dim focus:border-term-accent focus:outline-none"
        />
        <select
          value={sideFilter}
          onChange={(e) => setSideFilter(e.target.value as any)}
          className="border border-term-border2 bg-term-bg px-2 py-1 font-mono text-xxs text-term-text"
        >
          <option value="ALL">ALL SIDES</option>
          <option value="BUY">BUY</option>
          <option value="SELL">SELL</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="border border-term-border2 bg-term-bg px-2 py-1 font-mono text-xxs text-term-text"
        >
          <option value="ALL">ALL STATUS</option>
          <option value="NEW">NEW</option>
          <option value="PARTIAL">PARTIAL</option>
          <option value="FILLED">FILLED</option>
          <option value="CANCELLED">CANCELLED</option>
          <option value="REJECTED">REJECTED</option>
        </select>
        <div className="ml-auto font-mono text-xxs text-term-dim">
          {viewIds.length.toLocaleString()} / {engine.rowOrder.length.toLocaleString()} rows &middot;{" "}
          {eventRate.toLocaleString()} msg/s
        </div>
      </div>

      <div className="flex border-b border-term-border bg-term-panel2 font-mono text-xxs font-semibold text-term-dim">
        {COLUMNS.map((col, i) => (
          <button
            key={i}
            onClick={() => col.key !== ("id" as any) && setSort(col.key as SortKey)}
            style={{ width: col.width }}
            className="flex shrink-0 items-center gap-1 px-2 py-1.5 text-left uppercase tracking-wide hover:text-term-text"
          >
            {col.label}
            {sortKey === col.key && <span className="text-term-accent">{sortDir === "asc" ? "^" : "v"}</span>}
          </button>
        ))}
      </div>

      <div ref={parentRef} data-testid="blotter-scroll" className="flex-1 overflow-auto">
        <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
          {virtualRows.map((vr) => (
            <BlotterRow key={viewIds[vr.index]} id={viewIds[vr.index]} top={vr.start} />
          ))}
        </div>
      </div>
    </div>
  );
}

function BlotterRow({ id, top }: { id: string; top: number }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const qtyRef = useRef<HTMLDivElement>(null);
  const filledRef = useRef<HTMLDivElement>(null);
  const priceRef = useRef<HTMLDivElement>(null);
  const avgFillRef = useRef<HTMLDivElement>(null);
  const updatedRef = useRef<HTMLDivElement>(null);

  const row = engine.rows.get(id);

  useEffect(() => {
    if (!rowRef.current || !statusRef.current || !qtyRef.current || !filledRef.current || !priceRef.current || !avgFillRef.current || !updatedRef.current) {
      return;
    }
    const els: RowEls = {
      row: rowRef.current,
      status: statusRef.current,
      qty: qtyRef.current,
      filled: filledRef.current,
      price: priceRef.current,
      avgFill: avgFillRef.current,
      updated: updatedRef.current,
    };
    engine.registerRow(id, els);
    return () => engine.unregisterRow(id);
  }, [id]);

  if (!row) return null;

  return (
    <div
      ref={rowRef}
      data-row-id={id}
      style={{ position: "absolute", top, left: 0, right: 0, height: ROW_HEIGHT }}
      className="flex items-center border-b border-term-border/60 font-mono text-xxs text-term-text hover:bg-term-panel2"
    >
      <div style={{ width: "120px" }} className="shrink-0 px-2 text-term-dim">
        {id}
      </div>
      <div style={{ width: "70px" }} className="shrink-0 px-2 font-semibold">
        {row.symbol}
      </div>
      <div ref={statusRef} data-status={row.status} style={{ width: "76px" }} className="shrink-0 px-2 status-cell">
        {row.status}
      </div>
      <div
        ref={qtyRef}
        style={{ width: "90px" }}
        className={clsx("shrink-0 px-2 tabular-nums", row.side === "BUY" ? "text-term-up" : "text-term-down")}
      >
        {row.qty.toLocaleString()}
      </div>
      <div ref={filledRef} style={{ width: "90px" }} className="shrink-0 px-2 tabular-nums">
        {row.filledQty.toLocaleString()}
      </div>
      <div ref={priceRef} style={{ width: "90px" }} className="shrink-0 px-2 tabular-nums">
        {row.price.toFixed(2)}
      </div>
      <div ref={avgFillRef} style={{ width: "90px" }} className="shrink-0 px-2 tabular-nums text-term-dim">
        {row.avgFillPrice > 0 ? row.avgFillPrice.toFixed(2) : "-"}
      </div>
      <div style={{ width: "90px" }} className="shrink-0 px-2 text-term-dim">
        {row.trader}
      </div>
      <div style={{ width: "100px" }} className="shrink-0 px-2 text-term-dim">
        {row.desk}
      </div>
      <div style={{ width: "70px" }} className="shrink-0 px-2 text-term-dim">
        {row.venue}
      </div>
      <div ref={updatedRef} style={{ width: "90px" }} className="shrink-0 px-2 text-term-dim">
        {new Date(row.updatedAt).toLocaleTimeString("en-US", { hour12: false })}
      </div>
    </div>
  );
}
