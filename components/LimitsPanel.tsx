"use client";
import { useEffect, useState } from "react";
import { DESKS, SYMBOLS } from "@/server/types";
import { baseLimitFor } from "@/lib/limits";
import { useSession } from "@/lib/useSession";
import { clsx } from "clsx";
import type { LimitOverrideRequest } from "@/lib/makerChecker";

export function LimitsPanel() {
  const user = useSession();
  const [requests, setRequests] = useState<LimitOverrideRequest[]>([]);
  const [desk, setDesk] = useState(DESKS[0].id);
  const [symbol, setSymbol] = useState<string>(SYMBOLS[0]);
  const [requestedLimit, setRequestedLimit] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function refresh() {
    const res = await fetch("/api/limits/override");
    if (res.ok) {
      const data = await res.json();
      setRequests(data.requests);
    }
  }

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 4000);
    return () => clearInterval(id);
  }, []);

  const canMake = user?.role === "TRADER" || user?.role === "OPS";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/limits/override", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          desk,
          symbol,
          currentLimit: baseLimitFor(desk, symbol),
          requestedLimit: Number(requestedLimit),
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "request failed");
      } else {
        setReason("");
        setRequestedLimit("");
        await refresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex h-full flex-col overflow-auto">
      <div className="border-b border-term-border bg-term-panel px-3 py-3">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wide text-term-dim">
          Request Limit Override
        </h2>
        {!canMake && (
          <p className="mt-1 font-mono text-xxs text-term-amber">
            role {user?.role ?? "-"} cannot originate override requests (TRADER or OPS required)
          </p>
        )}
        <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-mono text-xxs text-term-dim">Desk</span>
            <select
              value={desk}
              onChange={(e) => setDesk(e.target.value)}
              className="border border-term-border2 bg-term-bg px-2 py-1 font-mono text-xxs text-term-text"
            >
              {DESKS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-xxs text-term-dim">Symbol</span>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="border border-term-border2 bg-term-bg px-2 py-1 font-mono text-xxs text-term-text"
            >
              {SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-xxs text-term-dim">
              Current Limit (${baseLimitFor(desk, symbol).toLocaleString()})
            </span>
            <input
              value={requestedLimit}
              onChange={(e) => setRequestedLimit(e.target.value)}
              placeholder="requested limit USD"
              inputMode="numeric"
              required
              className="w-40 border border-term-border2 bg-term-bg px-2 py-1 font-mono text-xxs text-term-text"
            />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className="font-mono text-xxs text-term-dim">Reason</span>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="justification (min 8 chars)"
              required
              className="w-full min-w-[220px] border border-term-border2 bg-term-bg px-2 py-1 font-mono text-xxs text-term-text"
            />
          </label>
          <button
            type="submit"
            disabled={!canMake || submitting}
            className="border border-term-accent bg-term-accent/10 px-3 py-1.5 font-mono text-xxs font-semibold text-term-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            SUBMIT REQUEST
          </button>
        </form>
        {error && <p className="mt-2 font-mono text-xxs text-term-down">{error}</p>}
      </div>

      <table className="w-full font-mono text-xs">
        <thead>
          <tr className="border-b border-term-border bg-term-panel2 text-left text-xxs uppercase text-term-dim">
            <th className="px-3 py-1.5 font-normal">ID</th>
            <th className="px-3 py-1.5 font-normal">Desk / Symbol</th>
            <th className="px-3 py-1.5 text-right font-normal">Current → Requested</th>
            <th className="px-3 py-1.5 font-normal">Maker</th>
            <th className="px-3 py-1.5 font-normal">Status</th>
            <th className="px-3 py-1.5 font-normal">Checker</th>
          </tr>
        </thead>
        <tbody>
          {requests.map((r) => (
            <tr key={r.id} className="border-b border-term-border/50">
              <td className="px-3 py-1.5 text-term-dim">{r.id}</td>
              <td className="px-3 py-1.5">
                {r.desk} / {r.symbol}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                ${r.currentLimit.toLocaleString()} &rarr; ${r.requestedLimit.toLocaleString()}
              </td>
              <td className="px-3 py-1.5">
                {r.makerUsername} <span className="text-term-dim">({r.makerRole})</span>
              </td>
              <td className="px-3 py-1.5">
                <span
                  className={clsx(
                    "px-1.5 py-0.5 text-xxs font-semibold",
                    r.status === "APPROVED" && "bg-term-updim text-term-up",
                    r.status === "REJECTED" && "bg-term-downdim text-term-down",
                    r.status === "PENDING" && "bg-term-amber/10 text-term-amber"
                  )}
                >
                  {r.status}
                </span>
              </td>
              <td className="px-3 py-1.5 text-term-dim">
                {r.checkerUsername ? `${r.checkerUsername} (${r.checkerRole})` : "-"}
              </td>
            </tr>
          ))}
          {requests.length === 0 && (
            <tr>
              <td colSpan={6} className="px-3 py-6 text-center text-term-dim">
                no override requests yet
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
