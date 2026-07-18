import { useEffect, useState } from "react";
import { ChevronDown, Signal, SignalLow, SignalMedium } from "lucide-react";
import type { AdaptiveSample } from "@/services/adaptiveBitrate";

interface Props {
  sample: AdaptiveSample | null;
}

/**
 * Compact in-call HUD showing live network health. Collapsed by default —
 * tap to expand for tier, loss, RTT, and bitrate. Auto-expands briefly when
 * quality drops so the user notices, then re-collapses.
 */
export function CallQualityIndicator({ sample }: Props) {
  const [open, setOpen] = useState(false);
  const [lastPoorAt, setLastPoorAt] = useState<number | null>(null);

  // Briefly flash open when we degrade to poor.
  useEffect(() => {
    if (!sample) return;
    if (sample.health === "poor" && lastPoorAt === null) {
      setLastPoorAt(Date.now());
      setOpen(true);
      const t = window.setTimeout(() => setOpen(false), 4000);
      return () => window.clearTimeout(t);
    }
    if (sample.health !== "poor" && lastPoorAt !== null) {
      setLastPoorAt(null);
    }
  }, [sample, lastPoorAt]);

  if (!sample) return null;

  const health = sample.health;
  const color =
    health === "good"
      ? "text-emerald-400"
      : health === "fair"
        ? "text-amber-400"
        : "text-rose-400";
  const dot =
    health === "good"
      ? "bg-emerald-400"
      : health === "fair"
        ? "bg-amber-400"
        : "bg-rose-400";
  const Icon =
    health === "good" ? Signal : health === "fair" ? SignalMedium : SignalLow;

  const kbps = Math.round(sample.bitrateBps / 1000);
  const loss = (sample.loss * 100).toFixed(1);
  const rtt = Math.round(sample.rttMs);

  return (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      aria-label={`Connection quality: ${health}. Tap for details.`}
      aria-expanded={open}
      className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/50 px-2.5 py-1 text-[11px] font-medium tracking-tight text-white/80 backdrop-blur-2xl transition-all hover:bg-black/60 active:scale-[0.97]"
    >
      <span className="relative flex h-2 w-2">
        <span
          className={`absolute inline-flex h-full w-full rounded-full opacity-60 ${
            health === "poor" ? "animate-ping" : ""
          } ${dot}`}
        />
        <span className={`relative inline-flex h-2 w-2 rounded-full ${dot}`} />
      </span>
      <Icon className={`h-3 w-3 ${color}`} strokeWidth={2.25} />
      {open ? (
        <span className="flex items-center gap-1.5 tabular-nums">
          <span className="text-white/90">{sample.tier}</span>
          <span className="text-white/25">·</span>
          <span className="text-white/70">{kbps}k</span>
          <span className="text-white/25">·</span>
          <span className="text-white/70">{rtt}ms</span>
          <span className="text-white/25">·</span>
          <span className="text-white/70">{loss}%</span>
        </span>
      ) : (
        <>
          <span className="capitalize">{health}</span>
          <ChevronDown className="h-3 w-3 text-white/40" strokeWidth={2.25} />
        </>
      )}
    </button>
  );
}
