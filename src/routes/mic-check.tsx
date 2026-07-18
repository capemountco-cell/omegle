import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Mic, MicOff, X } from "lucide-react";
import { AuroraBackdrop } from "@/components/chat/AuroraBackdrop";
import { GlassButton } from "@/components/chat/GlassButton";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/mic-check")({
  head: () => ({
    meta: [
      { title: "Mic Diagnostics — Vidmate" },
      {
        name: "description",
        content:
          "Check your microphone input level and confirm echo cancellation, noise suppression, and auto gain control are active.",
      },
    ],
  }),
  component: MicCheckPage,
});

type FlagState = "on" | "off" | "unknown";

interface DiagResult {
  requested: Record<string, boolean>;
  applied: Record<string, FlagState>;
  deviceLabel: string;
  sampleRate?: number;
  channelCount?: number;
}

function MicCheckPage() {
  const [status, setStatus] = useState<"idle" | "running" | "denied" | "error">(
    "idle",
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [diag, setDiag] = useState<DiagResult | null>(null);
  const [level, setLevel] = useState(0); // 0..1
  const [peak, setPeak] = useState(0);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const peakRef = useRef(0);
  const peakDecayAtRef = useRef(0);

  const stopAll = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (ctxRef.current) {
      ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => () => stopAll(), []);

  const start = async () => {
    stopAll();
    setStatus("running");
    setErrorMsg(null);
    setLevel(0);
    setPeak(0);
    peakRef.current = 0;

    const requested = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: { ideal: true },
          noiseSuppression: { ideal: true },
          autoGainControl: { ideal: true },
          channelCount: { ideal: 1 },
          sampleRate: { ideal: 48000 },
        },
        video: false,
      });
      streamRef.current = stream;

      const [track] = stream.getAudioTracks();
      try {
        await track.applyConstraints({
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        });
      } catch {
        /* keep browser defaults */
      }

      const settings = track.getSettings() as MediaTrackSettings & {
        echoCancellation?: boolean;
        noiseSuppression?: boolean;
        autoGainControl?: boolean;
        sampleRate?: number;
        channelCount?: number;
      };

      const flag = (v: boolean | undefined): FlagState =>
        v === true ? "on" : v === false ? "off" : "unknown";

      setDiag({
        requested,
        applied: {
          echoCancellation: flag(settings.echoCancellation),
          noiseSuppression: flag(settings.noiseSuppression),
          autoGainControl: flag(settings.autoGainControl),
        },
        deviceLabel: track.label || "Default microphone",
        sampleRate: settings.sampleRate,
        channelCount: settings.channelCount,
      });

      // Meter
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      ctxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.6;
      source.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);

      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        // Map RMS (~0..0.4 for speech) to 0..1 with mild gamma
        const norm = Math.min(1, Math.pow(rms * 3, 0.7));
        setLevel(norm);
        const now = performance.now();
        if (norm >= peakRef.current) {
          peakRef.current = norm;
          peakDecayAtRef.current = now + 800;
          setPeak(norm);
        } else if (now > peakDecayAtRef.current) {
          peakRef.current = Math.max(0, peakRef.current - 0.01);
          setPeak(peakRef.current);
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) {
      const err = e as DOMException;
      if (err.name === "NotAllowedError" || err.name === "SecurityError") {
        setStatus("denied");
      } else {
        setStatus("error");
        setErrorMsg(err.message || "Unable to access microphone.");
      }
    }
  };

  const stop = () => {
    stopAll();
    setStatus("idle");
    setLevel(0);
    setPeak(0);
  };

  const bars = 24;
  const activeBars = Math.round(level * bars);
  const peakBar = Math.round(peak * bars);

  return (
    <div className="relative min-h-dvh overflow-hidden bg-black text-white">
      <AuroraBackdrop />

      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between py-2">
          <Link
            to="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 text-[13px] text-white/75 backdrop-blur-xl transition-colors hover:bg-white/[0.08]"
            aria-label="Back"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
            Back
          </Link>
          <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-white/40">
            Mic Check
          </span>
          <span className="h-9 w-9" aria-hidden />
        </div>

        <div className="mt-6 space-y-2">
          <h1 className="text-[26px] font-semibold tracking-tight">
            Microphone diagnostics
          </h1>
          <p className="text-[14px] leading-relaxed text-white/60">
            Confirm your browser accepted echo cancellation, noise suppression,
            and automatic gain control — and watch a live input level.
          </p>
        </div>

        {/* Meter */}
        <div className="mt-6 rounded-3xl border border-white/[0.08] bg-white/[0.03] p-5 backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between">
            <div className="inline-flex items-center gap-2 text-[13px] font-medium text-white/80">
              {status === "running" ? (
                <Mic className="h-4 w-4" strokeWidth={2} />
              ) : (
                <MicOff className="h-4 w-4 text-white/50" strokeWidth={2} />
              )}
              Input level
            </div>
            <span className="text-[11px] tabular-nums text-white/45">
              {Math.round(level * 100)}%
            </span>
          </div>

          <div className="flex h-16 items-end gap-1">
            {Array.from({ length: bars }).map((_, i) => {
              const active = i < activeBars;
              const isPeak = i === peakBar - 1 && peakBar > activeBars;
              const heightPct = 20 + (i / bars) * 80;
              const color =
                i < bars * 0.6
                  ? "bg-emerald-400"
                  : i < bars * 0.85
                    ? "bg-amber-300"
                    : "bg-red-400";
              return (
                <div
                  key={i}
                  className="flex-1 rounded-sm bg-white/[0.06] transition-colors"
                  style={{ height: `${heightPct}%` }}
                >
                  <div
                    className={cn(
                      "h-full w-full rounded-sm transition-opacity",
                      active || isPeak ? color : "opacity-0",
                      isPeak && !active ? "opacity-80" : "",
                    )}
                  />
                </div>
              );
            })}
          </div>

          <p className="mt-3 text-[11px] text-white/40">
            Speak normally at a natural distance. Bars should reach the amber
            zone on peaks without clipping into red.
          </p>
        </div>

        {/* Constraint results */}
        <div className="mt-4 rounded-3xl border border-white/[0.08] bg-white/[0.03] p-5 backdrop-blur-xl">
          <h2 className="text-[13px] font-semibold tracking-tight text-white/85">
            Applied constraints
          </h2>
          <p className="mt-1 text-[11px] text-white/45">
            Reported by the browser via <code>getSettings()</code>.
          </p>

          <ul className="mt-4 space-y-2.5">
            <FlagRow
              label="Echo cancellation"
              state={diag?.applied.echoCancellation ?? "unknown"}
              disabled={!diag}
            />
            <FlagRow
              label="Noise suppression"
              state={diag?.applied.noiseSuppression ?? "unknown"}
              disabled={!diag}
            />
            <FlagRow
              label="Automatic gain control"
              state={diag?.applied.autoGainControl ?? "unknown"}
              disabled={!diag}
            />
          </ul>

          {diag && (
            <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-white/[0.06] pt-4 text-[11px]">
              <dt className="text-white/45">Device</dt>
              <dd className="truncate text-white/80" title={diag.deviceLabel}>
                {diag.deviceLabel}
              </dd>
              <dt className="text-white/45">Sample rate</dt>
              <dd className="text-white/80 tabular-nums">
                {diag.sampleRate ? `${diag.sampleRate} Hz` : "—"}
              </dd>
              <dt className="text-white/45">Channels</dt>
              <dd className="text-white/80 tabular-nums">
                {diag.channelCount ?? "—"}
              </dd>
            </dl>
          )}
        </div>

        {status === "denied" && (
          <p className="mt-4 rounded-2xl border border-red-500/20 bg-red-500/[0.06] px-4 py-3 text-[13px] text-red-200">
            Microphone permission is blocked. Enable it in your browser's site
            settings, then try again.
          </p>
        )}
        {status === "error" && errorMsg && (
          <p className="mt-4 rounded-2xl border border-red-500/20 bg-red-500/[0.06] px-4 py-3 text-[13px] text-red-200">
            {errorMsg}
          </p>
        )}

        <div className="mt-auto pt-6">
          {status === "running" ? (
            <GlassButton onClick={stop} variant="secondary" className="w-full">
              Stop test
            </GlassButton>
          ) : (
            <GlassButton onClick={start} className="w-full">
              {diag ? "Run again" : "Start mic test"}
            </GlassButton>
          )}
        </div>
      </div>
    </div>
  );
}

function FlagRow({
  label,
  state,
  disabled,
}: {
  label: string;
  state: FlagState;
  disabled?: boolean;
}) {
  const styles =
    state === "on"
      ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
      : state === "off"
        ? "border-red-400/25 bg-red-400/10 text-red-200"
        : "border-white/10 bg-white/[0.04] text-white/55";
  const Icon = state === "on" ? Check : state === "off" ? X : Mic;
  const text =
    state === "on" ? "Active" : state === "off" ? "Not applied" : "Unknown";
  return (
    <li
      className={cn(
        "flex items-center justify-between rounded-xl border px-3 py-2.5 text-[13px] transition-opacity",
        disabled ? "opacity-50" : "",
        state === "on"
          ? "border-white/[0.06] bg-white/[0.02]"
          : "border-white/[0.06] bg-white/[0.02]",
      )}
    >
      <span className="text-white/85">{label}</span>
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
          styles,
        )}
      >
        <Icon className="h-3 w-3" strokeWidth={2.25} />
        {text}
      </span>
    </li>
  );
}
