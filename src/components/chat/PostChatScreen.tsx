import { Flag, Globe2, SkipForward, SlidersHorizontal } from "lucide-react";
import type { MatchResult } from "@/services/supabaseMatchmakingService";
import { haptic } from "@/lib/haptics";
import { GlassButton } from "./GlassButton";
import bgImage4 from "@/assets/bg_img4.jpg.asset.json";

interface Props {
  lastMatch: MatchResult | null;
  onFindNew: () => void;
  onAdjustFilters: () => void;
  onReport: () => void;
}

/**
 * Shown after End or a completed chat. Compact recap + three actions.
 */
export function PostChatScreen({
  lastMatch,
  onFindNew,
  onAdjustFilters,
  onReport,
}: Props) {
  const country = lastMatch?.peerFilters.country ?? null;
  const shared = lastMatch?.sharedInterests ?? [];
  const canReport = !!lastMatch;

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-black px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(3rem,env(safe-area-inset-top))]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-6 text-center animate-float-up">
        <p className="text-xs font-medium uppercase tracking-[0.28em] text-white/40">
          Conversation ended
        </p>
        <h2 className="text-[2rem] font-semibold leading-tight tracking-tight text-white">
          Nice chat.
        </h2>

        {lastMatch && (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-white/[0.08] bg-white/[0.03] px-5 py-4 backdrop-blur-xl">
            {country && (
              <div className="flex items-center gap-2 text-sm text-white/75">
                <Globe2 className="h-4 w-4 text-white/55" strokeWidth={1.75} />
                <span>{country === "all" ? "Worldwide" : country}</span>
              </div>
            )}
            {shared.length > 0 && (
              <div className="flex flex-wrap justify-center gap-1.5">
                {shared.map((s) => (
                  <span
                    key={s}
                    className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-white/70"
                  >
                    {s}
                  </span>
                ))}
              </div>
            )}
            {!country && shared.length === 0 && (
              <p className="text-sm text-white/50">
                No shared details from that match.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="mx-auto flex w-full max-w-md flex-col gap-2.5">
        <GlassButton
          size="lg"
          className="w-full"
          onClick={() => {
            haptic("medium");
            onFindNew();
          }}
        >
          <SkipForward className="h-4 w-4" strokeWidth={2.25} />
          Find someone new
        </GlassButton>
        <GlassButton
          variant="secondary"
          size="md"
          className="w-full"
          onClick={onAdjustFilters}
        >
          <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} />
          Adjust filters
        </GlassButton>
        <GlassButton
          variant="ghost"
          size="md"
          className="w-full text-white/60"
          disabled={!canReport}
          onClick={() => {
            haptic("heavy");
            onReport();
          }}
        >
          <Flag className="h-4 w-4" strokeWidth={1.75} />
          Report user
        </GlassButton>
      </div>
    </div>
  );
}
