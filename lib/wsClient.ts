"use client";
import { useEffect, useRef } from "react";
import { engine } from "./engine";
import { useAppStore } from "./store";

// Feed transport:
//   "ws"     (default) connect to the Node feed server (npm run dev)
//   "worker" run the same simulator in a Web Worker (hosted demo, where
//            there is no long-lived socket server to connect to)
const FEED_MODE = process.env.NEXT_PUBLIC_FEED_MODE ?? "ws";
const FEED_URL = process.env.NEXT_PUBLIC_FEED_WS_URL ?? "ws://localhost:4001";

function handleFrame(data: unknown) {
  try {
    engine.ingest(JSON.parse(data as string));
  } catch {
    // ignore malformed frames
  }
}

// Owns the single feed connection for the whole app. Mount once near the
// root of the authenticated shell.
export function useFeedConnection() {
  const setConnection = useAppStore((s) => s.setConnection);
  const setEventRate = useAppStore((s) => s.setEventRate);
  const socketRef = useRef<WebSocket | null>(null);
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    function startWorker() {
      setConnection("connecting");
      const worker = new Worker(new URL("./feed.worker.ts", import.meta.url));
      workerRef.current = worker;
      worker.onmessage = (evt) => handleFrame(evt.data);
      worker.onerror = () => setConnection("closed");
      worker.postMessage({
        type: "start",
        seed: Number(process.env.NEXT_PUBLIC_FEED_SEED ?? 42),
        rows: 50_000,
        tickMs: 50,
        eventsPerTick: 140,
      });
      setConnection("open");
      engine.connected = true;
      engine.start();
    }

    function connect() {
      if (cancelled) return;
      setConnection("connecting");
      const ws = new WebSocket(FEED_URL);
      socketRef.current = ws;

      ws.onopen = () => {
        setConnection("open");
        engine.connected = true;
        engine.start();
      };
      ws.onmessage = (evt) => handleFrame(evt.data);
      ws.onclose = () => {
        setConnection("closed");
        engine.connected = false;
        if (!cancelled) retryTimer = setTimeout(connect, 1500);
      };
      ws.onerror = () => {
        ws.close();
      };
    }

    if (FEED_MODE === "worker") startWorker();
    else connect();

    const rateTimer = setInterval(() => {
      setEventRate(engine.getEventRate());
    }, 500);

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      clearInterval(rateTimer);
      socketRef.current?.close();
      workerRef.current?.terminate();
      workerRef.current = null;
      engine.stop();
    };
  }, [setConnection, setEventRate]);
}
