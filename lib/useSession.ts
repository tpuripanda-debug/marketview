"use client";
import { useEffect } from "react";
import { useAppStore } from "./store";

export function useSession() {
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);

  useEffect(() => {
    if (user) return;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setUser({ username: d.user.sub, name: d.user.name, role: d.user.role, desk: d.user.desk }))
      .catch(() => setUser(null));
  }, [user, setUser]);

  return user;
}
