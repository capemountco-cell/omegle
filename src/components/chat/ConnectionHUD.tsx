import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { ChatState } from "@/hooks/useVideoChat";

interface Props {
  state: ChatState;
  searchStartedAt: number | null;
}

function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m > 0) return `${m}:${s.toString().padStart(2, "0")}`;
  return `0:${s.toString().padStart(2, "0")}`;
}

function statusLabel(state: ChatState): string {
  switch (state) {
    case "searching":
      return "Searching";
    case "matched":
      return "Matched";
    case "connecting":
      return "Connecting";
    case "connected":
      return "Connected";
    case "error":
      return "Failed";
    default:
      return "";
  }
}

function dotColor(state: ChatState): string {
  switch (state) {
    case "searching":
      return "bg-emerald-400";
    case "matched":
      return "bg-amber-300";
    case "connecting":
      return "bg-white";
    case "connected":
      return "bg-emerald-400";
    case "error":
      return "bg-red-400";
    default:
      return "bg-white/40";
  }
}

export function ConnectionHUD({ state, searchStartedAt }: Props) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!searchStartedAt) {
      setElapsed(0);
      return;
    }
    setElapsed(Date.now() - searchStartedAt);
    const id = setInterval(
      () => setElapsed(Date.now() - searchStartedAt),
      1000,
    );
    return () => clearInterval(id);
  }, [searchStartedAt]);

  const label = statusLabel(state);
  if (!label) return null;

  const showTimer =
    state === "searching" || state === "matched" || state === "connecting";

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1.5 text-[13px] font-medium tracking-tight text-white/80 backdrop-blur-xl shadow-[0_8px_30px_-10px_rgba(0,0,0,0.5)] transition-colors duration-300",
      )}
    >
      <span
        className={cn(
          "relative flex h-2 w-2 shrink-0 rounded-full",
          dotColor(state),
        )}
      >
        {(state === "searching" || state === "connecting") && (
          <span
            className={cn(
              "absolute inset-0 rounded-full opacity-60 animate-hud-ping",
              dotColor(state),
            )}
          />
        )}
      </span>
      <span>{label}</span>
      {showTimer && searchStartedAt && (
        <span className="text-white/40">· {formatElapsed(elapsed)}</span>
      )}
    </div>
  );
}
