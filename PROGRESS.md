# PROGRESS

Status as of initial build: **done, verified working end to end.**

## Done

- [x] Node WebSocket feed server (`server/feed-server.ts`): 20 symbols,
      depth books, 50,000-row blotter, per-desk/symbol positions, seeded
      PRNG (mulberry32), batched event frames at ~2,800 msg/sec default.
- [x] Blotter: virtualized (`@tanstack/react-virtual`), rAF-coalesced
      ingestion engine (`lib/engine.ts`) with direct-DOM hot path,
      flash-on-change, sortable/filterable columns, sticky header.
- [x] Depth ladder: bid/ask size bars, last-trade marker, per-symbol
      selector.
- [x] Positions & P&L: realized/unrealized, grouped per desk.
- [x] Risk view: exposure vs. limit with breach highlighting, pending
      maker-checker approvals, live audit trail.
- [x] JWT auth (`jose`, Edge-safe) with 3 roles (TRADER/OPS/RISK), server
      enforced in `middleware.ts` (page routes) AND every `/api/limits/*`
      handler (`getSession()`), not just hidden in the UI.
- [x] Maker-checker (`lib/makerChecker.ts`): create requires
      TRADER/OPS + reason; decide requires RISK/OPS AND a different
      username than the maker; every action audited.
- [x] Vitest unit tests: 6 engine/coalescing tests, 8 maker-checker tests
      (including the exact "same user cannot approve their own request"
      case, both as TRADER→RISK-approver and OPS→OPS-self-approval-denied).
      `npm test` → 14/14 passing.
- [x] Playwright smoke test: login → blotter renders + virtualizes (< 200
      DOM rows mounted out of 50k) → depth ladder → raise override request
      → confirm TRADER is blocked from /dashboard/risk → login as RISK in
      a second page → approve → confirm APPROVED status. Passing.
- [x] `npm run bench`: real Playwright-driven FPS measurement against a
      production build, 50k rows, live feed, continuous scroll. Result
      recorded in `BENCHMARK.md`: **60fps average**, 0-2 dropped frames per
      20s window, holds at 60fps even at ~3.5x the default feed rate.
- [x] `npm install && npm run dev` verified from a clean state; `npm run
      build` clean (no warnings, no edge-runtime incompatibility
      warnings after the auth/users module split); `npm test` and
      `npm run test:e2e` both green.
- [x] No emoji in the UI — inline SVG icon set (`components/icons.tsx`).
      No marketing copy, no "About" page.
- [x] git initialized, conventional commits, no remote added.

## Known, documented scope cuts (see README.md "deliberate scope cut")

- Blotter sort/filter view recomputes on explicit change + a 3s tick, not
  on every message (full re-sort of 50k rows per message would be the
  actual thing that breaks the frame budget).
- In-memory storage for the blotter and the maker-checker store — a
  restart loses state. No database was in scope.
- FPS benchmark is Chromium-only, localhost-only (no real network
  jitter/latency modeled).

## If this became a real project next

- Swap `lib/makerChecker.ts`'s in-memory store for a real table.
- Add a persistence layer / replay log for the feed so a page refresh
  resumes mid-session instead of re-snapshotting.
- Cross-browser FPS benchmarking (Firefox, Safari) and a lower-end-hardware
  run to know the real floor, not just the M4 ceiling.
- WAF/rate limiting on the login route (currently no throttling on failed
  auth attempts — fine for a demo, not for anything real).
