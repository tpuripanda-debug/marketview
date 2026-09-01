// Small zustand slice for state that IS cheap to run through normal React
// reactivity: connection status, the active symbol for the depth ladder,
// blotter sort/filter controls, and the session user. The 50k-row hot path
// deliberately does NOT live here — see lib/engine.ts.
import { create } from "zustand";
import type { Role } from "./auth";

export type ConnectionStatus = "connecting" | "open" | "closed";

export type SortKey = "seq" | "symbol" | "qty" | "price" | "status" | "updatedAt";
export type SortDir = "asc" | "desc";

interface AppState {
  connection: ConnectionStatus;
  setConnection: (s: ConnectionStatus) => void;

  eventRate: number;
  setEventRate: (n: number) => void;

  activeSymbol: string;
  setActiveSymbol: (s: string) => void;

  blotterFilter: string;
  setBlotterFilter: (s: string) => void;

  blotterSideFilter: "ALL" | "BUY" | "SELL";
  setBlotterSideFilter: (s: "ALL" | "BUY" | "SELL") => void;

  blotterStatusFilter: "ALL" | "NEW" | "PARTIAL" | "FILLED" | "CANCELLED" | "REJECTED";
  setBlotterStatusFilter: (s: AppState["blotterStatusFilter"]) => void;

  sortKey: SortKey;
  sortDir: SortDir;
  setSort: (key: SortKey) => void;

  user: { username: string; name: string; role: Role; desk: string } | null;
  setUser: (u: AppState["user"]) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  connection: "connecting",
  setConnection: (s) => set({ connection: s }),

  eventRate: 0,
  setEventRate: (n) => set({ eventRate: n }),

  activeSymbol: "AAPL",
  setActiveSymbol: (s) => set({ activeSymbol: s }),

  blotterFilter: "",
  setBlotterFilter: (s) => set({ blotterFilter: s }),

  blotterSideFilter: "ALL",
  setBlotterSideFilter: (s) => set({ blotterSideFilter: s }),

  blotterStatusFilter: "ALL",
  setBlotterStatusFilter: (s) => set({ blotterStatusFilter: s }),

  sortKey: "seq",
  sortDir: "asc",
  setSort: (key) =>
    set((state) => ({
      sortKey: key,
      sortDir: state.sortKey === key && state.sortDir === "asc" ? "desc" : "asc",
    })),

  user: null,
  setUser: (u) => set({ user: u }),
}));
