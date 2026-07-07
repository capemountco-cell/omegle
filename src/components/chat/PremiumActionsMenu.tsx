// In-call premium actions menu. Currently exposes Mutual Reveal. Spotlight
// lives on pre-call surfaces (SearchingState) so we don't burden the
// in-call UI.
import { useState } from "react";
import { Eye, Sparkles } from "lucide-react";
import { PREMIUM_ACTIONS } from "@/lib/coinPacks";
import { Sheet } from "./Sheet";
import { SpotlightTimer } from "./SpotlightTimer";
import { haptic } from "@/lib/haptics";

interface Props {
  /** Called when user confirms Mutual Reveal. Hook handles balance/paywall. */
  onMutualReveal: () => void;
  /** Currently active reveal request — hides the trigger if not idle. */
  revealActive: boolean;
}

export function PremiumActionsMenu({ onMutualReveal, revealActive }: Props) {
  const [open, setOpen] = useState(false);
  const cost = PREMIUM_ACTIONS.mutual_reveal.cost;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          haptic("light");
          setOpen(true);
        }}
        disabled={revealActive}
        aria-label="Premium actions"
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-semibold tracking-tight text-emerald-100 backdrop-blur-2xl transition-colors hover:bg-emerald-400/15 active:scale-[0.98] disabled:opacity-50 animate-float-up"
      >
        <Sparkles className="h-3 w-3" strokeWidth={2.25} />
        Mutual Reveal
        <span className="text-emerald-200/70">·</span>
        <span className="tabular-nums text-emerald-50">{cost}</span>
      </button>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        labelledBy="premium-title"
        showClose
      >
        <div className="mb-4 flex items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-300/25 bg-emerald-300/10"
            style={{ boxShadow: "var(--orbit-glow)" }}
          >
            <Sparkles className="h-5 w-5 text-emerald-200" strokeWidth={1.75} />
          </div>
          <div>
            <h3 id="premium-title" className="text-lg font-semibold tracking-tight text-white">
              Premium moment
            </h3>
            <p className="text-xs text-white/55">
              Both people always choose — nothing happens without consent.
            </p>
          </div>
        </div>

        <div className="mb-3 flex justify-center">
          <SpotlightTimer />
        </div>



        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onMutualReveal();
          }}
          className="flex w-full items-center gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-left transition-all hover:border-white/25 hover:bg-white/[0.06] active:scale-[0.99]"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-300/20 bg-emerald-300/[0.08]">
            <Eye className="h-5 w-5 text-emerald-200" strokeWidth={1.75} />
          </div>
          <div className="flex-1">
            <div className="text-[15px] font-semibold text-white">
              Mutual Reveal Request
            </div>
            <div className="text-[13px] text-white/55">
              Ask to switch off Privacy Mode together.
            </div>
          </div>
          <div className="text-[15px] font-semibold tabular-nums text-white">
            {cost}
          </div>
        </button>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-white/40">
          Coins are only charged once your request is delivered. Declines and
          no-answers are always refunded.
        </p>
      </Sheet>
    </>
  );
}
