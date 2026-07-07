import { Globe2, Sparkles, X } from "lucide-react";
import type { MatchResult } from "@/services/supabaseMatchmakingService";
import { ConnectionHUD } from "./ConnectionHUD";
import { GlassButton } from "./GlassButton";

interface Props {
  match: MatchResult | null;
  /** true once WebRTC negotiation has started but remote video hasn't arrived */
  connecting: boolean;
  /** true once the connection is taking longer than usual but is still trying */
  slow: boolean;
  searchStartedAt: number | null;
  /** Abort the pending connection and return to searching. Always available. */
  onCancel: () => void;
}

/**
 * The hand-off between "matched" and the first remote video frame. Makes it
 * obvious the connection has already begun, and — critically — always offers a
 * graceful escape (Cancel) so a stalled connection can never trap the user.
 * After ~8s it softens into a "still connecting" state; the underlying state
 * machine auto-recovers to searching if it ultimately can't connect.
 */
export function MatchedTransition({
  match,
  connecting,
  slow,
  searchStartedAt,
  onCancel,
}: Props) {
  const country = match?.peerFilters.country;
  const shared = match?.sharedInterests ?? [];

  const title = slow ? "Still connecting…" : "Connecting you…";
  const sub = slow
    ? "We're finding the fastest route to your conversation."
    : "We found someone — setting up your connection.";

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-black px-6 text-center">
      {/* soft celebratory glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[70vh] w-[70vh] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-40 blur-[110px] animate-aurora"
        style={{ background: "var(--orbit-accent-2)" }}
        aria-hidden
      />

      <div
        className="relative z-10 flex flex-col items-center gap-6 animate-scale-in"
        aria-live="polite"
      >
        <div
          className="flex h-16 w-16 items-center justify-center rounded-3xl border border-white/15 bg-white/[0.06] backdrop-blur-xl"
          style={{ boxShadow: "var(--orbit-glow)" }}
        >
          <Sparkles className="h-7 w-7 text-white animate-breathe" strokeWidth={1.5} />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-[0.28em] text-white/50">
            Match found
          </p>
          <h2 className="text-[2rem] font-semibold leading-tight tracking-tight text-white">
            {title}
          </h2>
          <p className="mx-auto max-w-xs text-[14px] text-white/55">{sub}</p>
        </div>

        {(country || shared.length > 0) && (
          <div className="flex flex-col items-center gap-2.5">
            {country && (
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-sm text-white/80 backdrop-blur-xl">
                <Globe2 className="h-3.5 w-3.5 text-white/60" strokeWidth={2} />
                {country === "all" ? "Worldwide" : country}
              </div>
            )}
            {shared.length > 0 && (
              <div className="flex flex-wrap justify-center gap-1.5">
                {shared.slice(0, 4).map((s) => (
                  <span
                    key={s}
                    className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-white/70"
                  >
                    {s}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <ConnectionHUD
          state={connecting ? "connecting" : "matched"}
          searchStartedAt={searchStartedAt}
        />

        <GlassButton
          variant="secondary"
          size="lg"
          className="mt-1 min-w-[160px]"
          onClick={onCancel}
        >
          <X className="h-4 w-4" />
          Cancel
        </GlassButton>
      </div>
    </div>
  );
}
