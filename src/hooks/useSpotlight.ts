// Shared spotlight state. Spotlight is not fully wired to the backend yet,
// but any surface that offers or reflects Spotlight reads the remaining time
// from here so the countdown is consistent everywhere.
import { useEffect, useState } from "react";

const KEY = "vidmate.spotlight.until.v1";

export function getSpotlightUntil(): number | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= Date.now()) return null;
    return n;
  } catch {
    return null;
  }
}

export function setSpotlightUntil(ts: number | null) {
  try {
    if (ts == null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(ts));
    window.dispatchEvent(new CustomEvent("spotlight:change"));
  } catch {
    /* ignore */
  }
}

export function useSpotlight() {
  const [until, setUntil] = useState<number | null>(() => getSpotlightUntil());
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const refresh = () => setUntil(getSpotlightUntil());
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) refresh();
    };
    window.addEventListener("spotlight:change", refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("spotlight:change", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);

  const msLeft = until ? Math.max(0, until - now) : 0;
  const active = msLeft > 0;
  const minutesLeft = Math.ceil(msLeft / 60_000);

  useEffect(() => {
    if (until && msLeft === 0) setUntil(null);
  }, [until, msLeft]);

  return { active, msLeft, minutesLeft, until };
}
