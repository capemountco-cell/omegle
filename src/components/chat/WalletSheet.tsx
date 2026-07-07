// The premium wallet sheet: current balance + three coin pack cards.
import { useState } from "react";
import { Coins, Loader2, Sparkles } from "lucide-react";
import { COIN_PACK_LIST, type CoinPackId, type CoinPack } from "@/lib/coinPacks";
import { useWallet } from "@/state/WalletProvider";
import { haptic } from "@/lib/haptics";
import { toast } from "sonner";
import { Sheet } from "./Sheet";

interface Props {
  open: boolean;
  onClose: () => void;
}

const HIGHLIGHTS: Partial<Record<CoinPackId, string>> = {
  popular: "Most popular",
  best_value: "Best value",
};

export function WalletSheet({ open, onClose }: Props) {
  const { balance, buy } = useWallet();
  const [loadingId, setLoadingId] = useState<CoinPackId | null>(null);

  const onBuy = async (pack: CoinPack) => {
    if (loadingId) return;
    haptic("medium");
    setLoadingId(pack.id);
    try {
      await buy(pack.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : "checkout_failed";
      toast.error(`Couldn't start checkout: ${message}`);
      setLoadingId(null);
    }
    // If checkout succeeds we redirect away, so no need to reset state.
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      labelledBy="wallet-title"
      showClose
      size="md"
    >
      <div className="mb-5 flex items-center gap-3">
        <div
          className="flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-300/25 bg-amber-300/10"
          style={{ boxShadow: "var(--orbit-glow)" }}
        >
          <Coins className="h-5 w-5 text-amber-200" strokeWidth={1.75} />
        </div>
        <div>
          <h3 id="wallet-title" className="text-lg font-semibold tracking-tight text-white">
            Your wallet
          </h3>
          <p className="text-xs text-white/50">
            Coins power Mutual Reveal, Spotlight, and more.
          </p>
        </div>
      </div>

      <div className="mb-5 flex items-baseline gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.02] px-5 py-4">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/40">
          Balance
        </span>
        <span className="ml-auto text-3xl font-semibold tabular-nums tracking-tight text-white">
          {balance}
        </span>
        <span className="text-sm font-medium text-white/50">coins</span>
      </div>

      <div className="flex flex-col gap-2">
        {COIN_PACK_LIST.map((pack) => {
          const highlight = HIGHLIGHTS[pack.id];
          const price = (pack.amountCents / 100).toFixed(2);
          const isLoading = loadingId === pack.id;
          return (
            <button
              key={pack.id}
              type="button"
              disabled={loadingId !== null}
              onClick={() => void onBuy(pack)}
              className="group relative flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-left transition-all hover:border-white/25 hover:bg-white/[0.06] active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-300/20 bg-amber-300/[0.08]">
                <Coins className="h-4.5 w-4.5 text-amber-200" strokeWidth={2} />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[15px] font-semibold text-white">
                    {pack.label}
                  </span>
                  {highlight && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/80">
                      <Sparkles className="h-2.5 w-2.5" strokeWidth={2.5} />
                      {highlight}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-[13px] text-white/55">
                  <span className="tabular-nums text-white/85">{pack.coins}</span>{" "}
                  coins
                </div>
              </div>
              <div className="flex flex-col items-end">
                {isLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin text-white/70" />
                ) : (
                  <span className="text-[15px] font-semibold tabular-nums text-white">
                    ${price}
                  </span>
                )}
                <span className="text-[11px] text-white/40">one-time</span>
              </div>
            </button>
          );
        })}
      </div>

      <p className="mt-5 text-center text-[11px] leading-relaxed text-white/40">
        Secure checkout by Stripe. Coins never expire.
      </p>
    </Sheet>
  );
}
