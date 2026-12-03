// Marketview feed server — streams the simulated market data + OMS feed
// (server/simulator.ts) over a raw WebSocket server. No external infra:
// pure Node + `ws`. Deterministic by SEED so a demo run is reproducible
// frame for frame.
//
// Run: tsx server/feed-server.ts   (or `npm run dev:feed`)
// Env: PORT (default 4001), SEED (default 42), ROWS (default 50000),
//      TICK_MS (default 50), EVENTS_PER_TICK (default 140)

import { WebSocketServer, WebSocket } from "ws";
import { MarketSimulator } from "./simulator";

const PORT = Number(process.env.PORT ?? 4001);
const SEED = Number(process.env.SEED ?? 42);
const ROWS = Number(process.env.ROWS ?? 50_000);
const TICK_MS = Number(process.env.TICK_MS ?? 50);
const EVENTS_PER_TICK = Number(process.env.EVENTS_PER_TICK ?? 140);

const sim = new MarketSimulator({ seed: SEED, rows: ROWS, eventsPerTick: EVENTS_PER_TICK });

const wss = new WebSocketServer({ port: PORT });
console.log(
  `[feed] marketview feed server listening on ws://localhost:${PORT} seed=${SEED} rows=${ROWS}`
);

wss.on("connection", (ws) => {
  console.log("[feed] client connected");
  for (const frame of sim.snapshotFrames()) ws.send(frame);
  ws.on("close", () => console.log("[feed] client disconnected"));
});

// Tick loop: batches EVENTS_PER_TICK simulated events into one WS frame.
// This is the "high message rate" the client's rAF-coalesced store absorbs.
let tickCount = 0;
setInterval(() => {
  tickCount++;
  const frame = sim.tickFrame();
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) client.send(frame);
  }
  if (tickCount % 200 === 0) {
    console.log(`[feed] tick ${tickCount} clients=${wss.clients.size} events/tick=${EVENTS_PER_TICK}`);
  }
}, TICK_MS);
