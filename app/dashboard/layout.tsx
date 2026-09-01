"use client";
import { useEffect, useState } from "react";
import { Nav } from "@/components/Nav";
import { FpsMeter } from "@/components/FpsMeter";
import { useFeedConnection } from "@/lib/wsClient";
import { engine } from "@/lib/engine";
import { useAppStore } from "@/lib/store";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  useFeedConnection();
  const eventRate = useAppStore((s) => s.eventRate);
  const [rowCount, setRowCount] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setRowCount(engine.rowOrder.length), 500);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex h-screen flex-col bg-term-bg">
      <Nav />
      <div className="flex-1 overflow-hidden">{children}</div>
      <div className="shrink-0">
        <FpsMeter rowCount={rowCount} eventRate={eventRate} />
      </div>
    </div>
  );
}
