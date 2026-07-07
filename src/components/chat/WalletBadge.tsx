// Balance pill shown outside of active video calls. Tapping opens the
// wallet sheet. The balance animates gently when it increases so purchases
// feel rewarding.
import { useEffect, useRef, useState } from "react";
import { Coins } from "lucide-react";
import { useWallet } from "@/state/WalletProvider";
import { haptic } from "@/lib/haptics";

interface Props {
  className?: string;
}

export function WalletBadge({ className = "" }: Props) {
  const { balance, openWallet } = useWallet();
  const [pop, setPop] = useState(false);
  const prev = useRef(balance);

  useEffect(() => {
    if (balance > prev.current) {
      setPop(true);
      const t = setTimeout(() => setPop(false), 500);
      prev.current = balance;
      return () => clearTimeout(t);
    }
    prev.current = balance;
  }, [balance]);

  return (
    <button
      type="button"
      onClick={() => {
        haptic("light");
        openWallet();
      }}
      aria-label={`Wallet balance ${balance} coins`}
      className={`inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[13px] font-semibold tracking-tight text-white/90 backdrop-blur-2xl transition-all hover:border-white/20 hover:bg-white/[0.08] active:scale-[0.97] ${
        pop ? "scale-[1.06]" : ""
      } ${className}`}
    >
      <Coins
        className="h-3.5 w-3.5 text-amber-300"
        strokeWidth={2}
        aria-hidden
      />
      <span className="tabular-nums">{balance}</span>
    </button>
  );
}
