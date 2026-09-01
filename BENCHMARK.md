# Benchmark — Blotter FPS at 50,000 Rows

This is a measured result, not a target. The number below is exactly what
`scripts/measure-fps.ts` printed, reading the same `window.__mvFpsStats`
object the on-screen FPS meter (bottom of every dashboard page) shows the
user in real time. There is no separate "resume number" and "actual
number" — this file *is* the actual number.

## Method

- Production build (`next build && next start`), not dev mode. Dev mode is
  materially slower (unminified React, no compiler optimizations) and
  would overstate the win — the honest comparison run below shows the gap.
- Feed server seeded with the default `SEED=42`, `ROWS=50000`, streaming
  at the default rate (140 events per 50ms tick ≈ 2,800 events/sec).
- Headless Chromium (Playwright), 1600×900 viewport, launched fresh for
  each run — no warm cache carried between runs.
- Logged in as `j.reyes` (TRADER), landed on `/dashboard/blotter` with the
  full 50,000-row snapshot loaded (confirmed via `engine.rowOrder.length`
  before the timing window starts).
- 20-second measurement window with **continuous programmatic scrolling**
  the whole time (`scrollTop += 800px` every ~120ms, direction flips
  randomly) — an idle tab holding 60fps proves nothing about a live
  blotter; this keeps the virtualizer doing real mount/unmount work and
  the hot-path DOM writes landing on rows that are actually changing
  position on screen, at the same time the feed is pushing updates.
- FPS is measured from actual `requestAnimationFrame` callback deltas, not
  a synthetic counter. A frame counting as "dropped" means its delta
  exceeded 1.5× the expected 16.7ms interval.
- Machine: Apple M4 (MacBook Air), macOS 26.3.1, Node v25.5.0.

Reproduce: `npm run build && npm run bench` (or `npm run bench -- --prod`
is the default; pass no flag to benchmark dev mode instead, for
comparison).

## Result — production build, default feed rate (~2,800 msg/sec)

| Run | Avg FPS | Min FPS | Dropped frames | Total frames | Window |
|---|---|---|---|---|---|
| 1 | **60.0** | 53 | 0 / 1210 (0.0%) | 1210 | 20.17s |
| 2 | **60.0** | 30 | 1 / 1209 (0.08%) | 1209 | 20.16s |

Both runs held a 60fps average across the full 20-second scrolling window.
The two single-digit-count "dropped frames" are momentary (one-frame)
stalls, most likely coinciding with a virtualizer re-render on a scroll
direction reversal, not a sustained drop. Only ~40-55 blotter rows are
ever mounted in the DOM at once (virtualization working as intended) out
of 50,000 total.

## Stress result — 500 events/tick (~10,000 msg/sec, ~3.5x default rate)

| Avg FPS | Min FPS | Dropped frames |
|---|---|---|
| **60.0** | 30 | 2 / 1212 (0.17%) |

Held 60fps average even at roughly 3.5x the feed's default message rate.
This is the headroom check, not the claimed operating point.

## Dev-mode comparison (for context, not the claimed number)

Running the identical scenario against `next dev` instead of a production
build:

| Avg FPS | Min FPS | Dropped frames |
|---|---|---|
| 60.0 | 30 | 3 / 1210 (0.25%) |

Dev mode is close here because the blotter's hot path (direct DOM writes,
rAF-coalesced ingestion) barely touches React's render path at all — that
is the point of the architecture (see README.md "Performance"). A
component that leaned on React re-renders per message would show a much
larger dev/prod gap.

## What this does and doesn't prove

- **Does prove:** the rAF-coalesced ingestion + virtualization + direct-DOM
  hot path holds 60fps with 50,000 live rows and a continuously scrolling
  viewport, under a real WebSocket feed, in a real browser.
- **Does not prove:** performance under real network jitter/latency (this
  is localhost), on lower-end hardware, or in Firefox/Safari (only
  Chromium was benchmarked). Treat the M4/Chromium number as the ceiling,
  not a cross-device guarantee — this is stated in README.md as well.
