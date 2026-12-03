// In-browser feed: runs the same MarketSimulator as server/feed-server.ts
// inside a Web Worker and posts the same JSON frames the WebSocket would
// send. Used by the hosted demo, where there is no long-lived socket
// server. The simulation runs off the main thread, so the UI still only
// pays for parsing + rAF-coalesced ingestion, exactly like the WS path.

import { MarketSimulator } from "../server/simulator";

type Start = { type: "start"; seed: number; rows: number; tickMs: number; eventsPerTick: number };

let timer: ReturnType<typeof setInterval> | null = null;

self.onmessage = (evt: MessageEvent<Start>) => {
  const msg = evt.data;
  if (msg.type !== "start" || timer) return;
  const sim = new MarketSimulator({ seed: msg.seed, rows: msg.rows, eventsPerTick: msg.eventsPerTick });
  for (const frame of sim.snapshotFrames()) self.postMessage(frame);
  timer = setInterval(() => self.postMessage(sim.tickFrame()), msg.tickMs);
};
