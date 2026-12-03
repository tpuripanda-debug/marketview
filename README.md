# Marketview — Real-Time Trading Operations Console

**Live demo:** https://tpuripanda-marketview.vercel.app (sign in with any demo account below). The hosted build runs the same market simulator in a Web Worker instead of the Node WebSocket server (`NEXT_PUBLIC_FEED_MODE=worker`), since serverless hosting has no long-lived socket process.

A trading operations console: a live order blotter, a depth-of-book
ladder, positions/P&L, and a risk view with a maker-checker approval flow
gating limit overrides. Built as a portfolio project targeting the bar a
real trading-desk internal tool has to clear — dense, dark,
information-first, no chrome.

Stack: Next.js 15 (App Router) · TypeScript · React 19 · Tailwind ·
raw WebSockets (`ws`) · TanStack Virtual · Zustand · JWT (`jose`) ·
Vitest + Playwright.

## Run it

```bash
npm install
npm run dev        # starts the feed server (ws://localhost:4001) AND next dev (http://localhost:3000) together
```

Open `http://localhost:3000`, sign in with one of the three demo accounts
shown on the login screen (`j.reyes` / `trader123` — TRADER,
`m.okafor` / `ops123` — OPS, `s.lindqvist` / `risk123` — RISK).

```bash
npm test          # Vitest — store/coalescing + maker-checker unit tests
npm run test:e2e  # Playwright — one smoke test, boots both servers itself
npm run build     # production build
npm run bench     # real FPS measurement at 50k rows, prints + backs BENCHMARK.md
```

All of the above run from a clean checkout with no external services, no
Docker, no database — the "market" is simulated entirely in
`server/feed-server.ts`, a plain Node WebSocket server.

## Architecture

```
server/feed-server.ts   deterministic (seeded) market + OMS simulator, raw WebSocket
lib/engine.ts           the blotter's data engine — rAF-coalesced ingestion, direct DOM writes
lib/store.ts            zustand slice for the CHEAP reactive state (connection, filters, sort)
lib/makerChecker.ts     maker-checker rules — server-only, unit-tested directly
lib/auth.ts             JWT (jose) verify/issue — Edge-safe, used by middleware.ts
lib/users.ts            bcrypt demo credential store — Node-only, API routes only
middleware.ts           server-side route gating by role (JWT cookie, Edge runtime)
app/api/limits/*        maker-checker + audit trail REST endpoints
components/Blotter.tsx  the 50k-row virtualized table
components/DepthLadder  bid/ask ladder with size bars + last-trade marker
components/Positions    realized/unrealized P&L per desk
components/Risk         exposure vs limit + approve/reject + audit trail
```

### Why a Node WebSocket server, not mocked data

`server/feed-server.ts` runs as its own process (`npm run dev:feed`), holds
20 symbols' depth books, 50,000 live order rows, and per-desk positions in
memory, and streams batched events over a raw `ws` connection at a fixed
tick rate (default 50ms / 140 events per tick ≈ 2,800 msg/sec). Everything
is generated from a seeded PRNG (`server/rng.ts`, mulberry32) — the same
`SEED` reproduces the identical sequence of prices, fills, and depth
changes every run, which is what "deterministic seed so demos repeat"
means in practice: re-run the demo twice and the blotter does the exact
same thing both times.

### Performance: why 50,000 live rows don't cost a React render per message

This is the part of the resume line that has to be literally true, so it's
worth spelling out the mechanism rather than asserting it:

1. **The WS client never touches React.** `lib/wsClient.ts`'s `onmessage`
   handler calls `engine.ingest(msg)`, which just pushes onto a plain
   array (`lib/engine.ts`). No `setState`, no re-render, per message.
2. **A single `requestAnimationFrame` loop drains that queue once per
   frame** (`MarketEngine.flush()`), applying all queued mutations to
   plain `Map`s in one pass. At the default feed rate that's ~47
   mutations per 16.7ms frame instead of 47 separate React commits — this
   is the "batched updates via requestAnimationFrame coalescing" the
   resume line refers to.
3. **Visible rows register their actual DOM nodes with the engine**
   (`engine.registerRow(id, els)`) when `@tanstack/react-virtual` mounts
   them. On each flush, a changed row that's currently on-screen gets its
   cells updated with `el.textContent = ...` directly — no React
   reconciliation for the hot path at all — and a CSS class toggle drives
   the flash-on-change animation (`animate-flash-up` in
   `tailwind.config.ts`).
4. **React only re-renders for structural events**: scrolling (owned by
   the virtualizer, which only mounts ~40-60 rows at a time out of
   50,000), or explicit sort/filter changes and a 3s periodic refresh of
   the materialized view — see the comment in `components/Blotter.tsx` for
   why full re-sort doesn't happen on every one of the ~2,800 events/sec
   (it would defeat the entire point of the architecture above).
5. **Depth ladder and positions/P&L** are small (20 symbols, ≤80
   desk/symbol pairs) so they run through normal zustand-adjacent React
   state without any of the above — that scale doesn't need it.

The FPS meter visible on every dashboard page (`components/FpsMeter.tsx`)
measures real `requestAnimationFrame` deltas, not a decorative counter,
and exposes `window.__mvFpsStats` — the exact object
`scripts/measure-fps.ts` reads to produce `BENCHMARK.md`. **Measured
result: 60fps average, 0-2 dropped frames per 20s window (a `Playwright`
+ production-build test, 50,000 rows, continuous scrolling, live feed at
~2,800 msg/sec) — see `BENCHMARK.md` for the full methodology and both
individual runs.**

### Auth and role gating

Three roles: `TRADER`, `OPS`, `RISK`. Login (`app/api/auth/login/route.ts`)
issues a JWT (`jose`, HS256) in an `httpOnly` cookie. `middleware.ts` runs
on every `/dashboard/*` request **on the Edge runtime** — this is why JWT
verification (`lib/auth.ts`) uses `jose` instead of `jsonwebtoken`: `jose`'s
HMAC path runs on WebCrypto, which the Edge runtime has, where Node's
`crypto` module doesn't exist. The bcrypt-backed credential store
(`lib/users.ts`) is Node-only and is imported exclusively by the login API
route — never by middleware — because `bcryptjs` needs
`process.nextTick`/`setImmediate`, which the Edge runtime doesn't provide
either. (This split is why a `bcryptjs is not supported in the Edge
Runtime` build warning does *not* appear — it did in an earlier version of
this file before the split; keeping `lib/auth.ts` dependency-light is
deliberate, not incidental.)

Route-to-role mapping lives in one place, `ROUTE_ROLES` in `lib/auth.ts`,
consulted by both `middleware.ts` (page-level redirect) and every
`/api/limits/*` route handler (`getSession()` re-verifies the same cookie
server-side — the UI hiding a button is never the actual gate).

### Maker-checker

`lib/makerChecker.ts` is the entire enforcement surface for limit
overrides, and it is the one module every `/api/limits/*` route calls into
— never trusting anything the client claims about who's asking:

- `createOverrideRequest` — only `TRADER` or `OPS` can raise a request; a
  substantive reason is required.
- `decideOverrideRequest` — only `RISK` or `OPS` can decide; and **the
  checker's username can never equal the maker's username, full stop**,
  even if that user also holds an eligible role. This is the actual
  four-eyes rule, enforced server-side, and it's what
  `tests/unit/makerChecker.test.ts` asserts directly (including the case
  where an OPS user tries to approve their own OPS-raised request).
- Every create/approve/reject writes an `AuditEntry`; the Risk view
  (`components/Risk.tsx`) renders the full trail live.
- An `APPROVED` override raises the effective exposure limit for that
  desk/symbol pair (`components/Risk.tsx`'s `computeExposures`) — nothing
  takes effect until a *different, eligible* user has signed off.

Storage is in-memory, pinned to `globalThis` (see the comment at the top
of `lib/makerChecker.ts`) so it survives Next.js dev-mode's per-route
module recompilation — a real deployment swaps this for a database table
keyed by request id; that's an explicit, documented scope cut (see
`PROGRESS.md`), not an oversight.

## What's a deliberate scope cut (and what that means for the resume line)

- **Blotter sort/filter is not re-applied on every message.** It recomputes
  on an explicit filter/sort change and a 3-second periodic tick, not on
  every one of the ~2,800 events/sec — full re-sort of 50k rows on every
  message would be the thing that actually kills the frame budget the FPS
  claim is about. Live cell updates (fills, status, price) still land in
  real time regardless of when the view was last re-sorted; only the
  ordering/membership of the visible list lags the sort/filter controls by
  up to 3s.
- **Persistence is in-memory** for both the blotter and the maker-checker
  store (pinned to `globalThis`, see above) — a restart loses state. No
  external infra was in scope for this project.
- **Chromium-only FPS benchmark.** See `BENCHMARK.md`'s "what this does and
  doesn't prove" section.
- **No real trading venue connectivity** — the "market" is a documented
  seeded simulator, not a claim of real market data.

None of these cuts touch the two claims the resume line makes: the
blotter genuinely streams over WebSockets through virtualized rendering at
a measured 60fps with 50,000 rows, and the maker-checker flow genuinely
gates every limit override behind a different-user, role-checked,
server-enforced approval with a full audit trail.
