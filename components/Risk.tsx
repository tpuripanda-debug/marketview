"use client";
import { useEffect, useState } from "react";
import { engine } from "@/lib/engine";
import { baseLimitFor } from "@/lib/limits";
import { useSession } from "@/lib/useSession";
import { clsx } from "clsx";
import type { LimitOverrideRequest, AuditEntry } from "@/lib/makerChecker";

interface ExposureRow {
  desk: string;
  symbol: string;
  exposure: number;
  limit: number;
  breach: boolean;
  pctOfLimit: number;
}

function computeExposures(overrides: LimitOverrideRequest[]): ExposureRow[] {
  const approvedByKey = new Map<string, number>();
  for (const o of overrides) {
    if (o.status === "APPROVED") approvedByKey.set(`${o.desk}:${o.symbol}`, o.requestedLimit);
  }
  const rows: ExposureRow[] = [];
  for (const p of engine.positions.values()) {
    const exposure = Math.abs(p.netQty * p.markPrice);
    const limit = approvedByKey.get(`${p.desk}:${p.symbol}`) ?? baseLimitFor(p.desk, p.symbol);
    rows.push({
      desk: p.desk,
      symbol: p.symbol,
      exposure,
      limit,
      breach: exposure > limit,
      pctOfLimit: (exposure / limit) * 100,
    });
  }
  return rows.sort((a, b) => b.pctOfLimit - a.pctOfLimit);
}

export function Risk() {
  const user = useSession();
  const [overrides, setOverrides] = useState<LimitOverrideRequest[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [rows, setRows] = useState<ExposureRow[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const [ovrRes, auditRes] = await Promise.all([fetch("/api/limits/override"), fetch("/api/limits/audit")]);
    if (ovrRes.ok) {
      const d = await ovrRes.json();
      setOverrides(d.requests);
      setRows(computeExposures(d.requests));
    }
    if (auditRes.ok) {
      const d = await auditRes.json();
      setAudit(d.audit);
    }
  }

  useEffect(() => {
    refresh();
    const wsUnsub = engine.onFrame(() => setRows((r) => computeExposures(overrides)));
    const interval = setInterval(refresh, 4000);
    return () => {
      wsUnsub();
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function decide(requestId: string, approve: boolean) {
    setBusyId(requestId);
    setError(null);
    try {
      const res = await fetch("/api/limits/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, approve }),
      });
      const data = await res.json();
      if (!res.ok) setError(`${data.code}: ${data.error}`);
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  const pending = overrides.filter((o) => o.status === "PENDING");
  const breaches = rows.filter((r) => r.breach);

  return (
    <div className="grid h-full grid-rows-[auto_1fr] overflow-hidden">
      <div className="grid grid-cols-3 gap-px overflow-auto border-b border-term-border bg-term-border">
        <div className="bg-term-panel px-3 py-2 font-mono">
          <div className="text-xxs uppercase text-term-dim">Breaches</div>
          <div className={clsx("text-lg font-semibold", breaches.length > 0 ? "text-term-down" : "text-term-up")}>
            {breaches.length}
          </div>
        </div>
        <div className="bg-term-panel px-3 py-2 font-mono">
          <div className="text-xxs uppercase text-term-dim">Pending Approvals</div>
          <div className={clsx("text-lg font-semibold", pending.length > 0 ? "text-term-amber" : "text-term-text")}>
            {pending.length}
          </div>
        </div>
        <div className="bg-term-panel px-3 py-2 font-mono">
          <div className="text-xxs uppercase text-term-dim">Tracked Positions</div>
          <div className="text-lg font-semibold text-term-text">{rows.length}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 divide-x divide-term-border overflow-hidden">
        <div className="flex flex-col overflow-hidden">
          <div className="border-b border-term-border bg-term-panel2 px-3 py-1.5 font-mono text-xxs font-semibold uppercase tracking-wide text-term-dim">
            Exposure vs Limit
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-full font-mono text-xs">
              <thead>
                <tr className="border-b border-term-border text-left text-xxs uppercase text-term-dim">
                  <th className="px-3 py-1 font-normal">Desk / Symbol</th>
                  <th className="px-3 py-1 text-right font-normal">Exposure</th>
                  <th className="px-3 py-1 text-right font-normal">Limit</th>
                  <th className="px-3 py-1 text-right font-normal">% of Limit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={`${r.desk}:${r.symbol}`}
                    className={clsx("border-b border-term-border/50", r.breach && "bg-term-downdim/60")}
                  >
                    <td className="px-3 py-1">
                      {r.desk} / <span className="font-semibold">{r.symbol}</span>
                    </td>
                    <td className="px-3 py-1 text-right tabular-nums">${Math.round(r.exposure).toLocaleString()}</td>
                    <td className="px-3 py-1 text-right tabular-nums text-term-dim">
                      ${r.limit.toLocaleString()}
                    </td>
                    <td
                      className={clsx(
                        "px-3 py-1 text-right tabular-nums font-semibold",
                        r.breach ? "text-term-down" : r.pctOfLimit > 80 ? "text-term-amber" : "text-term-dim"
                      )}
                    >
                      {r.pctOfLimit.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-col overflow-hidden">
          <div className="border-b border-term-border bg-term-panel2 px-3 py-1.5 font-mono text-xxs font-semibold uppercase tracking-wide text-term-dim">
            Pending Limit Overrides — Maker-Checker
          </div>
          {error && <p className="border-b border-term-border bg-term-downdim px-3 py-1.5 font-mono text-xxs text-term-down">{error}</p>}
          <div className="flex-1 overflow-auto">
            {pending.length === 0 && (
              <p className="px-3 py-6 text-center font-mono text-xxs text-term-dim">no pending requests</p>
            )}
            {pending.map((r) => {
              const isMaker = user?.username === r.makerUsername;
              const canApprove = user && (user.role === "RISK" || user.role === "OPS") && !isMaker;
              return (
                <div key={r.id} className="border-b border-term-border/60 px-3 py-2 font-mono text-xxs">
                  <div className="flex items-center justify-between">
                    <span className="text-term-text">
                      {r.id} &middot; {r.desk}/{r.symbol}
                    </span>
                    <span className="text-term-dim">
                      ${r.currentLimit.toLocaleString()} &rarr; ${r.requestedLimit.toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 text-term-dim">
                    maker <span className="text-term-text">{r.makerUsername}</span> ({r.makerRole}): {r.reason}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      disabled={!canApprove || busyId === r.id}
                      onClick={() => decide(r.id, true)}
                      className="border border-term-up bg-term-updim px-2 py-1 font-semibold text-term-up disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      APPROVE
                    </button>
                    <button
                      disabled={!canApprove || busyId === r.id}
                      onClick={() => decide(r.id, false)}
                      className="border border-term-down bg-term-downdim px-2 py-1 font-semibold text-term-down disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      REJECT
                    </button>
                    {isMaker && <span className="text-term-amber">you raised this request — cannot self-approve</span>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-y border-term-border bg-term-panel2 px-3 py-1.5 font-mono text-xxs font-semibold uppercase tracking-wide text-term-dim">
            Audit Trail
          </div>
          <div className="max-h-48 overflow-auto">
            {audit.map((a) => (
              <div key={a.id} className="border-b border-term-border/40 px-3 py-1 font-mono text-xxs text-term-dim">
                <span className="text-term-text">{new Date(a.ts).toLocaleTimeString("en-US", { hour12: false })}</span>{" "}
                {a.action} {a.requestId} by <span className="text-term-text">{a.actorUsername}</span> ({a.actorRole}) —{" "}
                {a.detail}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
