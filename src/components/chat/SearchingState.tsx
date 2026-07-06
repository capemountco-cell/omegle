import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { GuestFilters } from "@/lib/guestSession";
import type { ChatState } from "@/hooks/useVideoChat";
import { LocalPreview } from "./LocalPreview";
import { GlassButton } from "./GlassButton";
import { ConnectionHUD } from "./ConnectionHUD";

interface Props {
  filters: GuestFilters;
  localStream: MediaStream | null;
  state: ChatState;
  searchStartedAt: number | null;
  onCancel: () => void;
}

const SEARCH_MESSAGES = [
  "Searching nearby…",
  "Searching globally…",
  "Finding someone who shares your interests…",
  "Preparing a secure connection…",
];

export function SearchingState({
  filters,
  localStream,
  state,
  searchStartedAt,
  onCancel,
}: Props) {
  const [msgIdx, setMsgIdx] = useState(0);

  useEffect(() => {
    if (state !== "searching" && state !== "idle") return;
    const id = setInterval(
      () => setMsgIdx((i) => (i + 1) % SEARCH_MESSAGES.length),
      2000,
    );
    return () => clearInterval(id);
  }, [state]);

  const title =
    state === "matched"
      ? "Match found"
      : state === "connecting"
        ? "Connecting…"
        : SEARCH_MESSAGES[msgIdx];
  const sub =
    state === "matched"
      ? "Getting your connection ready."
      : state === "connecting"
        ? "Almost there."
        : "Hang tight — this usually takes just a moment.";

  const chips = [
    filters.matchWith,
    filters.ageRange,
    filters.country === "all" ? "worldwide" : filters.country,
    ...filters.interests.slice(0, 3),
  ];

  return (
    <div className="relative flex min-h-screen flex-col bg-black overflow-hidden">
      <LocalPreview
        stream={localStream}
        className="absolute inset-0 h-full w-full scale-110 opacity-30 blur-2xl"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/70 to-black" />

      {/* Aurora glow behind orbit */}
      <div
        className="pointer-events-none absolute left-1/2 top-[38%] h-[60vh] w-[60vh] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-40 blur-[100px] animate-aurora"
        style={{ background: "var(--orbit-accent)" }}
        aria-hidden
      />

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-8 px-6 text-center animate-float-up">
        {/* Orbit rings */}
        <div className="relative flex h-40 w-40 items-center justify-center">
          <div className="absolute inset-0 rounded-full border border-white/10 animate-orbit-spin" />
          <div className="absolute inset-4 rounded-full border border-white/[0.07] animate-orbit-spin-reverse" />
          <div className="absolute inset-9 rounded-full border border-white/15 animate-orbit-spin" />
          <div
            className="absolute -top-1 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-white animate-orbit-spin origin-[50%_82px]"
            style={{ boxShadow: "var(--orbit-glow)" }}
          />
          <div
            className="relative h-14 w-14 rounded-full bg-white animate-breathe"
            style={{ boxShadow: "var(--orbit-glow)" }}
          />
        </div>

        <div className="space-y-2" aria-live="polite">
          <h2 className="min-h-[2rem] text-2xl font-semibold tracking-tight text-white transition-opacity duration-300">
            {title}
          </h2>
          <p className="text-[15px] text-white/55">{sub}</p>
        </div>

        <div className="flex max-w-sm flex-wrap justify-center gap-2">
          {chips.map((c) => (
            <span
              key={c}
              className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-medium text-white/70 backdrop-blur-xl"
            >
              {c}
            </span>
          ))}
        </div>
      </div>

      <div className="relative z-10 flex flex-col items-center gap-4 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <ConnectionHUD state={state} searchStartedAt={searchStartedAt} />
        <GlassButton
          variant="secondary"
          size="lg"
          className="w-full"
          onClick={onCancel}
        >
          <X className="h-4 w-4" />
          Cancel
        </GlassButton>
      </div>
    </div>
  );
}
