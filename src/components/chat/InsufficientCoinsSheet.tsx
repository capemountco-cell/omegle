// "Not enough coins" paywall. Explains what the user tried to do, shows the
// gap, and offers the pack cards inline.
import { Coins, Zap } from "lucide-react";
import { COIN_PACK_LIST, type CoinPackId } from "@/lib/coinPacks";
import { useWallet } from "@/state/WalletProvider";
import { haptic } from "@/lib/haptics";
import { toast } from "sonner";
import { useState } from "react";
import { Sheet } from "./Sheet";

interface Props {
  open: boolean;
  actionLabel: string;
  required: number;
  onClose: () => void;
}

export function InsufficientCoinsSheet({
  open,
  actionLabel,
  required,
  onClose,
}: Props) {
  const { balance, buy } = useWallet();
  const [loadingId, setLoadingId] = useState<CoinPackId | null>(null);
  const missing = Math.max(0, required - balance);

  const onBuy = async (packId: CoinPackId) => {
    if (loadingId) return;
    haptic("medium");
    setLoadingId(packId);
    try {
      await buy(packId);
    } catch (err) {
      const message = err instanceof Error ? err.message : "checkout_failed";
      toast.error(`Couldn't start checkout: ${message}`);
      setLoadingId(null);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} labelledBy="paywall-title" showClose>
      <div className="mb-5 flex items-center gap-3">
        <div
          className="flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-300/30 bg-amber-300/10"
          style={{ boxShadow: "var(--orbit-glow)" }}
        >
          <Zap className="h-5 w-5 text-amber-200" strokeWidth={1.75} />
        </div>
        <div>
          <h3 id="paywall-title" className="text-lg font-semibold tracking-tight text-white">
            {missing > 0 ? `${missing} more coins needed` : "Top up your wallet"}
          </h3>
          <p className="text-xs text-white/55">
            {actionLabel} costs {required} coins.
          </p>
        </div>
      </div>

      <div className="mb-5 flex items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-[13px]">
        <div className="flex items-center gap-2 text-white/60">
          <Coins className="h-3.5 w-3.5 text-amber-200" strokeWidth={2} />
          Current balance
        </div>
        <div className="tabular-nums font-semibold text-white">
          {balance} <span className="text-white/40">/ {required}</span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {COIN_PACK_LIST.map((pack) => {
          const price = (pack.amountCents / 100).toFixed(2);
          const isLoading = loadingId === pack.id;
          const active = pack.coins >= required;
          return (
            <button
              key={pack.id}
              type="button"
              disabled={loadingId !== null}
              onClick={() => void onBuy(pack.id)}
              className={`flex flex-col items-center gap-1 rounded-2xl border p-3 text-center transition-all active:scale-[0.98] disabled:cursor-wait disabled:opacity-70 ${
                active
                  ? "border-white/25 bg-white/[0.06] hover:border-white/40"
                  : "border-white/[0.06] bg-white/[0.02] hover:border-white/15"
              }`}
            >
              <Coins
                className="h-4 w-4 text-amber-200"
                strokeWidth={2}
              />
              <span className="text-[15px] font-semibold tabular-nums text-white">
                {pack.coins}
              </span>
              <span className="text-[11px] text-white/50">{pack.label}</span>
              <span className="mt-1 text-[13px] font-semibold text-white">
                {isLoading ? "…" : `$${price}`}
              </span>
            </button>
          );
        })}
      </div>

      <p className="mt-4 text-center text-[11px] text-white/40">
        Secure checkout by Stripe · Coins never expire
      </p>
    </Sheet>
  );
}
