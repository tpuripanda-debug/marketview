"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

const DEMO_ACCOUNTS = [
  { username: "j.reyes", password: "trader123", role: "TRADER" },
  { username: "m.okafor", password: "ops123", role: "OPS" },
  { username: "s.lindqvist", password: "risk123", role: "RISK" },
];

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "login failed");
        return;
      }
      router.push(params.get("next") ?? "/dashboard/blotter");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex h-full items-center justify-center bg-term-bg">
      <div className="w-full max-w-sm border border-term-border bg-term-panel p-6">
        <div className="mb-6 flex items-baseline gap-2 font-mono">
          <span className="text-xl font-bold text-term-accent">MV</span>
          <span className="text-sm font-semibold tracking-wide text-term-text">MARKETVIEW</span>
        </div>
        <p className="mb-4 font-mono text-xxs text-term-dim">
          Trading operations console. Sign in with a role-scoped session.
        </p>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-mono text-xxs uppercase text-term-dim">Username</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus
              required
              className="border border-term-border2 bg-term-bg px-2 py-1.5 font-mono text-xs text-term-text focus:border-term-accent focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-xxs uppercase text-term-dim">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="border border-term-border2 bg-term-bg px-2 py-1.5 font-mono text-xs text-term-text focus:border-term-accent focus:outline-none"
            />
          </label>
          {error && <p className="font-mono text-xxs text-term-down">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="mt-1 border border-term-accent bg-term-accent/10 py-1.5 font-mono text-xs font-semibold text-term-accent disabled:opacity-50"
          >
            {loading ? "SIGNING IN…" : "SIGN IN"}
          </button>
        </form>

        <div className="mt-6 border-t border-term-border pt-4">
          <p className="mb-2 font-mono text-xxs uppercase text-term-dim">Demo Accounts</p>
          <div className="flex flex-col gap-1">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.username}
                type="button"
                onClick={() => {
                  setUsername(a.username);
                  setPassword(a.password);
                }}
                className="flex items-center justify-between border border-term-border2 px-2 py-1 font-mono text-xxs text-term-dim hover:border-term-accent hover:text-term-text"
              >
                <span>{a.username}</span>
                <span className="text-term-dim">{a.role}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
