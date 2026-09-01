// Baseline desk/symbol gross-exposure limits (USD notional). This is
// deliberately a static config for the demo — a real risk system would
// pull these from a limits service. An APPROVED maker-checker override
// (see lib/makerChecker.ts) raises the effective limit for that
// desk/symbol pair; nothing takes effect until a different user with an
// approval-eligible role signs off.
import { DESKS, SYMBOLS } from "@/server/types";

export const BASE_LIMIT_USD = 3_000_000;

export function baseLimitFor(_desk: string, _symbol: string): number {
  return BASE_LIMIT_USD;
}

export const ALL_DESK_SYMBOL_PAIRS = DESKS.flatMap((d) => SYMBOLS.map((s) => ({ desk: d.id, symbol: s })));
