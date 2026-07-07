import { useEffect, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Sparkles, X, UserSearch, Clock } from "lucide-react";
import type { GuestFilters } from "@/lib/guestSession";
import type { ChatState } from "@/hooks/useVideoChat";
import { haptic } from "@/lib/haptics";
import { usePinSession } from "@/hooks/usePinSession";
import { LocalPreview } from "./LocalPreview";
import { GlassButton } from "./GlassButton";
import { ConnectionHUD } from "./ConnectionHUD";
import { SpotlightTimer } from "./SpotlightTimer";
import { SpotlightCTA } from "./SpotlightCTA";
import { SessionPinCard } from "./SessionPinCard";
import { JoinByPinSheet } from "./JoinByPinSheet";
import { IncomingPinRequestSheet } from "./IncomingPinRequestSheet";

interface Props {
  filters: GuestFilters;
  localStream: MediaStream | null;
  state: ChatState;
  searchStartedAt: number | null;
  onCancel: () => void;
  onRefresh: () => void;
  onAdjustFilters: () => void;
}

const SEARCH_MESSAGES = [
  "Searching nearby…",
  "Searching globally…",
  "Finding someone who shares your interests…",
  "Preparing a secure connection…",
];

// Thresholds (ms) for progressive reassurance during a slow search.
const SLOW_MS = 20_000;
const VERY_SLOW_MS = 45_000;
const NO_MATCH_MS = 75_000;

// Progress ring geometry
const RING_R = 88;
const CIRCUMFERENCE = 2 * Math.PI * RING_R;

export function SearchingState({
  filters,
  localStream,
  state,
  searchStartedAt,
  onCancel,
  onRefresh,
  onAdjustFilters,
}: Props) {
  const [msgIdx, setMsgIdx] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [joinOpen, setJoinOpen] = useState(false);
  const {
    pin,
    incoming,
    outbound,
    requestJoin,
    respond,
    cancelOutbound,
    dismissIncoming,
  } = usePinSession({
    enabled: state === "searching" || state === "idle",
    onResponse: (_id, status) => {
      if (status === "declined") toast.info("Request declined.");
      else if (status === "expired") toast.info("Request expired.");
      else if (status === "cancelled") toast.info("Request cancelled.");
      if (status !== "accepted") setJoinOpen(false);
    },
  });

  useEffect(() => {
    if (state !== "searching" && state !== "idle") return;
    const id = setInterval(
      () => setMsgIdx((i) => (i + 1) % SEARCH_MESSAGES.length),
      2000,
    );
    return () => clearInterval(id);
  }, [state]);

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

  const isSlow = elapsed >= SLOW_MS;
  const isVerySlow = elapsed >= VERY_SLOW_MS;
  const noMatches = elapsed >= NO_MATCH_MS;

  const title = isVerySlow
    ? "Still looking for the right match"
    : isSlow
      ? "It's quieter than usual right now"
      : SEARCH_MESSAGES[msgIdx];

  const sub = isVerySlow
    ? "Broadening your filters usually finds someone faster."
    : isSlow
      ? "We're widening the search — hang tight, or try refreshing."
      : "Hang tight — this usually takes just a moment.";

  const chips = [
    filters.matchWith,
    filters.ageRange,
    filters.country === "all" ? "worldwide" : filters.country,
    ...filters.interests.slice(0, 3),
  ];

  const handleRefresh = () => {
    haptic("medium");
    onRefresh();
  };

  const progress = Math.min(elapsed / NO_MATCH_MS, 1);
  const dashOffset = CIRCUMFERENCE * (1 - progress);
  const elapsedSec = Math.floor(elapsed / 1000);

  if (noMatches) {
    return (
      <div className="relative flex min-h-dvh flex-col bg-black overflow-hidden">
        <LocalPreview
          stream={localStream}
          className="absolute inset-0 h-full w-full scale-110 opacity-20 blur-2xl"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/80 to-black" />

        <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center animate-float-up">
          <div
            className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl"
            style={{ boxShadow: "var(--orbit-glow)" }}
          >
            <UserSearch className="h-7 w-7 text-white/80" strokeWidth={1.75} />
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              No matches right now
            </h2>
            <p className="mx-auto max-w-xs text-[15px] leading-relaxed text-white/60">
              Nobody matching your filters is online at the moment. Try again in
              a bit, or broaden your filters to reach more people.
            </p>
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

        <div className="relative z-10 flex flex-col items-center gap-3 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <GlassButton size="lg" className="w-full" onClick={handleRefresh}>
            <RefreshCw className="h-4 w-4" />
            Try again
          </GlassButton>
          <div className="flex w-full gap-2">
            <GlassButton
              variant="secondary"
              size="lg"
              className="flex-1"
              onClick={onAdjustFilters}
            >
              Adjust filters
            </GlassButton>
            <GlassButton
              variant="secondary"
              size="lg"
              className="flex-1"
              onClick={onCancel}
            >
              <X className="h-4 w-4" />
              Cancel
            </GlassButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-dvh flex-col bg-black overflow-hidden">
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
        {/* Orbit + progress ring */}
        <div className="relative flex h-52 w-52 items-center justify-center">
          <svg
            className="absolute inset-0 h-full w-full -rotate-90"
            viewBox="0 0 208 208"
            aria-hidden
          >
            <circle
              cx="104"
              cy="104"
              r={RING_R}
              fill="none"
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1.5"
            />
            <circle
              cx="104"
              cy="104"
              r={RING_R}
              fill="none"
              stroke="var(--orbit-accent)"
              strokeOpacity="0.4"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              style={{ transition: "stroke-dashoffset 1s linear" }}
            />
          </svg>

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
        </div>

        <div className="space-y-2" aria-live="polite">
          <h2 className="min-h-[2rem] text-2xl font-semibold tracking-tight text-white transition-opacity duration-300">
            {title}
          </h2>
          <p className="mx-auto max-w-xs text-[15px] text-white/55">{sub}</p>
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

        <SpotlightTimer />

        <SessionPinCard pin={pin} onJoinByPin={() => setJoinOpen(true)} />

        {/* Subtle elapsed timer */}
        <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-white/30 uppercase">
          <Clock className="h-3 w-3" />
          <span>{elapsedSec}s</span>
          <span className="mx-0.5 text-white/15">·</span>
          <span>retry at 75s</span>
        </div>

        {isVerySlow && (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[12.5px] text-white/60 backdrop-blur-xl animate-fade-in">
            <span className="inline-flex items-center gap-1.5 text-white/75">
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} /> A tip
            </span>
            <span>
              Try setting country to <b className="text-white/85">worldwide</b>{" "}
              or removing an interest to reach more people.
            </span>
          </div>
        )}
      </div>

      <div className="relative z-10 flex flex-col items-center gap-3 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <ConnectionHUD state={state} searchStartedAt={searchStartedAt} />

        {isSlow ? (
          <div className="flex w-full flex-col gap-2 animate-float-up">
            <GlassButton
              size="lg"
              className="w-full"
              onClick={handleRefresh}
            >
              <RefreshCw className="h-4 w-4" />
              Refresh search
            </GlassButton>
            <div className="flex gap-2">
              {isVerySlow && (
                <GlassButton
                  variant="secondary"
                  size="lg"
                  className="flex-1"
                  onClick={onAdjustFilters}
                >
                  Adjust filters
                </GlassButton>
              )}
              <GlassButton
                variant="secondary"
                size="lg"
                className="flex-1"
                onClick={onCancel}
              >
                <X className="h-4 w-4" />
                Cancel
              </GlassButton>
            </div>
          </div>
        ) : (
          <GlassButton
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={onCancel}
          >
            <X className="h-4 w-4" />
            Cancel
          </GlassButton>
        )}
      </div>
      <JoinByPinSheet
        open={joinOpen}
        pending={!!outbound}
        pendingUntil={outbound?.expiresAt ?? null}
        onClose={() => setJoinOpen(false)}
        onSubmit={async (p) => {
          await requestJoin(p);
        }}
        onCancelPending={() => {
          void cancelOutbound();
          setJoinOpen(false);
        }}
      />
      <IncomingPinRequestSheet
        request={incoming}
        onAccept={() => respond(incoming!.requestId, true)}
        onDecline={() => respond(incoming!.requestId, false)}
        onDismiss={dismissIncoming}
      />
    </div>
  );
}
