import { Globe2, Sparkles } from "lucide-react";
import type { MatchResult } from "@/services/supabaseMatchmakingService";
import { ConnectionHUD } from "./ConnectionHUD";

interface Props {
  match: MatchResult | null;
  /** true once WebRTC negotiation has started but remote video hasn't arrived */
  connecting: boolean;
  searchStartedAt: number | null;
}

/**
 * Brief 1–2s celebratory hand-off shown between "matched" and the first
 * remote video frame. Purely visual — the underlying state machine advances
 * on its own; this screen just fades out when VideoCallView mounts.
 */
export function MatchedTransition({ match, connecting, searchStartedAt }: Props) {
  const country = match?.peerFilters.country;
  const shared = match?.sharedInterests ?? [];

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-black px-6 text-center">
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
            Matched
          </p>
          <h2 className="text-[2rem] font-semibold leading-tight tracking-tight text-white">
            Say hello.
          </h2>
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

        <p className="text-[13px] text-white/45">
          {connecting ? "Connecting…" : "Getting ready…"}
        </p>
        <ConnectionHUD
          state={connecting ? "connecting" : "matched"}
          searchStartedAt={searchStartedAt}
        />
      </div>
    </div>
  );
}
