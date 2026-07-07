// Premium Spotlight upsell shown when matching is slow. Handles the whole
// flow: shows the active timer when Spotlight is on, otherwise spends coins
// and activates a 15-minute priority window. Insufficient balance defers to
// the shared wallet paywall.
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { PREMIUM_ACTIONS } from "@/lib/coinPacks";
import { useWallet } from "@/state/WalletProvider";
import { useSpotlight, setSpotlightUntil } from "@/hooks/useSpotlight";
import { haptic } from "@/lib/haptics";
import { GlassButton } from "./GlassButton";
import { SpotlightTimer } from "./SpotlightTimer";

export function SpotlightCTA({ className }: { className?: string }) {
  const { active } = useSpotlight();
  const { spend, openPaywall, balance } = useWallet();
  const [loading, setLoading] = useState(false);
  const action = PREMIUM_ACTIONS.spotlight;

  if (active) {
    return (
      <div
        className={`flex w-full flex-col items-center gap-1.5 rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] px-4 py-3 backdrop-blur-xl animate-float-up ${className ?? ""}`}
      >
        <SpotlightTimer />
        <p className="text-[11.5px] text-amber-100/70">
          You're being shown to more people right now.
        </p>
      </div>
    );
  }

  const onActivate = async () => {
    if (loading) return;
    haptic("medium");
    setLoading(true);
    try {
      // Pre-check balance so we never surface a raw "insufficient_funds"
      // error — go straight to the wallet paywall instead.
      if (balance < action.cost) {
        openPaywall(action.label, action.cost);
        return;
      }
      const next = await spend({
        amount: action.cost,
        reason: "spotlight",
        metadata: { durationMinutes: action.durationMinutes },
      });
      if (next === null) {
        openPaywall(action.label, action.cost);
        return;
      }
      const until =
        Date.now() + (action.durationMinutes ?? 15) * 60_000;
      setSpotlightUntil(until);
      toast.success("Spotlight active — priority matching on");
    } catch (err) {
      // Keep raw errors in the console only; never surface backend codes.
      console.warn("[spotlight] activation failed", err);
      openPaywall(action.label, action.cost);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`flex w-full flex-col gap-1.5 animate-float-up ${className ?? ""}`}>
      <GlassButton
        size="lg"
        className="w-full"
        onClick={() => void onActivate()}
        disabled={loading}
      >
        <Sparkles className="h-4 w-4" strokeWidth={2.25} />
        {loading ? "Activating…" : `Get Spotlight · ${action.cost}`}
      </GlassButton>
      <p className="text-center text-[11.5px] text-white/50">
        Be discovered faster with priority matching · 15 min
      </p>
    </div>
  );
}
