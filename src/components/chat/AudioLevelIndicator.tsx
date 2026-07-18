import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  stream: MediaStream | null;
  muted?: boolean;
}

/**
 * Small in-call HUD chip that reflects live microphone loudness and warns on
 * clipping. Confirms audio capture (and the DSP chain) is actually working —
 * distinct from CallQualityIndicator which surfaces network health.
 */
export function AudioLevelIndicator({ stream, muted }: Props) {
  const [level, setLevel] = useState(0); // smoothed RMS 0..1
  const [clipping, setClipping] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const clipUntilRef = useRef(0);

  useEffect(() => {
    if (!stream || muted) {
      setLevel(0);
      setClipping(false);
      return;
    }
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;

    let cancelled = false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    ctxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.5;
    source.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);

    const tick = () => {
      if (cancelled) return;
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      let peak = 0;
      for (let i = 0; i < buf.length; i++) {
        const s = buf[i];
        sum += s * s;
        const a = Math.abs(s);
        if (a > peak) peak = a;
      }
      const rms = Math.sqrt(sum / buf.length);
      const norm = Math.min(1, Math.pow(rms * 3, 0.7));
      setLevel(norm);

      const now = performance.now();
      if (peak >= 0.98) clipUntilRef.current = now + 1200;
      setClipping(now < clipUntilRef.current);

      rafRef.current = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      ctx.close().catch(() => {});
      ctxRef.current = null;
    };
  }, [stream, muted]);

  // Auto-expand briefly when clipping starts.
  useEffect(() => {
    if (!clipping) return;
    setExpanded(true);
    const t = setTimeout(() => setExpanded(false), 2500);
    return () => clearTimeout(t);
  }, [clipping]);

  const bars = 10;
  const active = Math.round(level * bars);
  const loudness = Math.round(level * 100);

  const state: "silent" | "ok" | "hot" | "clip" = clipping
    ? "clip"
    : level > 0.85
      ? "hot"
      : level > 0.03
        ? "ok"
        : "silent";

  const dot =
    state === "clip"
      ? "bg-red-400"
      : state === "hot"
        ? "bg-amber-300"
        : state === "ok"
          ? "bg-emerald-400"
          : "bg-white/40";

  const label =
    state === "clip"
      ? "Clipping"
      : state === "hot"
        ? "Loud"
        : muted
          ? "Muted"
          : state === "silent"
            ? "Silent"
            : "Mic OK";

  return (
    <button
      type="button"
      onClick={() => setExpanded((v) => !v)}
      className={cn(
        "pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-black/50 py-1.5 pl-2 pr-2.5 text-[11px] font-medium tracking-tight text-white/85 backdrop-blur-2xl transition-all animate-float-up",
        expanded ? "gap-2" : "",
      )}
      aria-label="Microphone level"
      aria-expanded={expanded}
    >
      {muted ? (
        <MicOff className="h-3 w-3 text-white/50" strokeWidth={2.25} />
      ) : state === "clip" ? (
        <AlertTriangle className="h-3 w-3 text-red-300" strokeWidth={2.25} />
      ) : (
        <Mic className="h-3 w-3" strokeWidth={2.25} />
      )}
      <span
        className={cn("h-1.5 w-1.5 rounded-full transition-colors", dot)}
        aria-hidden
      />
      <span className="tabular-nums">{label}</span>
      {expanded && !muted && (
        <>
          <span className="text-white/25">·</span>
          <span className="flex h-3 items-end gap-[2px]">
            {Array.from({ length: bars }).map((_, i) => {
              const on = i < active;
              const color =
                i < bars * 0.7
                  ? "bg-emerald-400"
                  : i < bars * 0.9
                    ? "bg-amber-300"
                    : "bg-red-400";
              const h = 30 + (i / bars) * 70;
              return (
                <span
                  key={i}
                  className={cn(
                    "w-[2px] rounded-[1px]",
                    on ? color : "bg-white/15",
                  )}
                  style={{ height: `${h}%` }}
                />
              );
            })}
          </span>
          <span className="tabular-nums text-white/60">{loudness}%</span>
        </>
      )}
    </button>
  );
}
