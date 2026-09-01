"use client";
import { useEffect, useRef, useState } from "react";

// Real frame-timing instrument: measures actual requestAnimationFrame
// callback deltas (i.e. real browser paint cadence), not a decorative
// counter. A frame is counted "dropped" if its delta exceeds 1.5x the
// display's expected frame interval. Stats are exposed on
// window.__mvFpsStats so the Playwright benchmark script (scripts/measure-fps.ts)
// can read the SAME numbers shown on screen — the figure in BENCHMARK.md is
// this instrument's output, not a separate hand-tuned number.
export interface FpsStats {
  fps: number;
  avgFps: number;
  minFps: number;
  droppedFrames: number;
  totalFrames: number;
  sampleWindowMs: number;
}

declare global {
  interface Window {
    __mvFpsStats?: FpsStats;
  }
}

export function FpsMeter({ rowCount, eventRate }: { rowCount: number; eventRate: number }) {
  const [stats, setStats] = useState<FpsStats>({
    fps: 0,
    avgFps: 0,
    minFps: 0,
    droppedFrames: 0,
    totalFrames: 0,
    sampleWindowMs: 0,
  });

  const frameTimes = useRef<number[]>([]);
  const dropped = useRef(0);
  const total = useRef(0);
  const minFpsRef = useRef(Infinity);
  const startRef = useRef(0);
  const lastRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const expectedInterval = 1000 / 60;
    startRef.current = performance.now();
    lastRef.current = startRef.current;

    function tick(now: number) {
      const delta = now - lastRef.current;
      lastRef.current = now;
      total.current += 1;
      if (delta > expectedInterval * 1.5) dropped.current += 1;

      frameTimes.current.push(delta);
      if (frameTimes.current.length > 120) frameTimes.current.shift();

      const windowMs = frameTimes.current.reduce((a, b) => a + b, 0);
      const instFps = delta > 0 ? Math.min(60, 1000 / delta) : 60;
      const avgFps = windowMs > 0 ? Math.min(60, (frameTimes.current.length / windowMs) * 1000) : 60;
      minFpsRef.current = Math.min(minFpsRef.current, instFps);

      const next: FpsStats = {
        fps: Math.round(instFps),
        avgFps: Math.round(avgFps * 10) / 10,
        minFps: Math.round(minFpsRef.current),
        droppedFrames: dropped.current,
        totalFrames: total.current,
        sampleWindowMs: Math.round(now - startRef.current),
      };
      window.__mvFpsStats = next;
      setStats(next);

      rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const dropPct = stats.totalFrames > 0 ? (stats.droppedFrames / stats.totalFrames) * 100 : 0;
  const color = stats.avgFps >= 55 ? "text-term-up" : stats.avgFps >= 40 ? "text-term-amber" : "text-term-down";

  return (
    <div
      data-testid="fps-meter"
      className="flex items-center gap-4 border border-term-border bg-term-panel px-3 py-1.5 font-mono text-xxs text-term-dim"
    >
      <span className={`font-semibold ${color}`}>{stats.avgFps.toFixed(1)} FPS</span>
      <span>
        min <span className="text-term-text">{Number.isFinite(stats.minFps) ? stats.minFps : "-"}</span>
      </span>
      <span>
        dropped <span className="text-term-text">{stats.droppedFrames}</span> ({dropPct.toFixed(2)}%)
      </span>
      <span>
        rows <span className="text-term-text">{rowCount.toLocaleString()}</span>
      </span>
      <span>
        feed <span className="text-term-text">{eventRate.toLocaleString()}</span>/s
      </span>
    </div>
  );
}
