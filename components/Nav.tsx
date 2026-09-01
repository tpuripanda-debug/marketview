"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clsx } from "clsx";
import { useSession } from "@/lib/useSession";
import { useAppStore } from "@/lib/store";
import { IconBlotter, IconLadder, IconPositions, IconRisk, IconLimits, IconLogout, IconDot } from "./icons";

const LINKS = [
  { href: "/dashboard/blotter", label: "Blotter", icon: IconBlotter, roles: ["TRADER", "OPS", "RISK"] },
  { href: "/dashboard/depth", label: "Depth", icon: IconLadder, roles: ["TRADER", "OPS", "RISK"] },
  { href: "/dashboard/positions", label: "Positions", icon: IconPositions, roles: ["TRADER", "OPS", "RISK"] },
  { href: "/dashboard/limits", label: "Limits", icon: IconLimits, roles: ["TRADER", "OPS", "RISK"] },
  { href: "/dashboard/risk", label: "Risk", icon: IconRisk, roles: ["RISK", "OPS"] },
];

export function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const user = useSession();
  const connection = useAppStore((s) => s.connection);
  const setUser = useAppStore((s) => s.setUser);

  async function logout() {
    await fetch("/api/auth/login", { method: "DELETE" });
    setUser(null);
    router.push("/login");
  }

  return (
    <nav className="flex h-12 shrink-0 items-center gap-1 border-b border-term-border bg-term-panel px-3">
      <div className="mr-4 flex items-center gap-2 font-mono text-sm font-bold tracking-tight text-term-text">
        <span className="text-term-accent">MV</span>
        <span className="text-term-dim">/</span>
        <span>MARKETVIEW</span>
      </div>

      {LINKS.filter((l) => !user || l.roles.includes(user.role)).map((l) => {
        const Icon = l.icon;
        const active = pathname?.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={clsx(
              "flex items-center gap-1.5 border-b-2 px-3 py-3 font-mono text-xxs font-semibold uppercase tracking-wide",
              active
                ? "border-term-accent text-term-text"
                : "border-transparent text-term-dim hover:text-term-text"
            )}
          >
            <Icon width={14} height={14} />
            {l.label}
          </Link>
        );
      })}

      <div className="ml-auto flex items-center gap-4 font-mono text-xxs">
        <span className="flex items-center gap-1.5 text-term-dim">
          <IconDot className={connection === "open" ? "text-term-up" : connection === "connecting" ? "text-term-amber" : "text-term-down"} />
          FEED {connection.toUpperCase()}
        </span>
        {user && (
          <span className="text-term-dim">
            {user.name} &middot; <span className="text-term-text">{user.role}</span>
          </span>
        )}
        <button onClick={logout} className="flex items-center gap-1 text-term-dim hover:text-term-down">
          <IconLogout width={14} height={14} />
          LOGOUT
        </button>
      </div>
    </nav>
  );
}
