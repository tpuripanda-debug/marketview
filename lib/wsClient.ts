"use client";
import { useEffect, useRef } from "react";
import { engine } from "./engine";
import { useAppStore } from "./store";

const FEED_URL = process.env.NEXT_PUBLIC_FEED_WS_URL ?? "ws://localhost:4001";

// Owns the single WebSocket connection to the feed server for the whole
// app. Mount once near the root of the authenticated shell.
export function useFeedConnection() {
  const setConnection = useAppStore((s) => s.setConnection);
  const setEventRate = useAppStore((s) => s.setEventRate);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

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
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string);
          engine.ingest(msg);
        } catch {
          // ignore malformed frames
        }
      };
      ws.onclose = () => {
        setConnection("closed");
        engine.connected = false;
        if (!cancelled) retryTimer = setTimeout(connect, 1500);
      };
      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    const rateTimer = setInterval(() => {
      setEventRate(engine.getEventRate());
    }, 500);

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      clearInterval(rateTimer);
      socketRef.current?.close();
      engine.stop();
    };
  }, [setConnection, setEventRate]);
}
