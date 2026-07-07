// Compact header PIN button. Sits immediately to the left of the coin balance
// and opens the PIN sheet in one tap from anywhere in the app. Renders nothing
// until a session PIN exists (i.e. before the first search), so it never shows
// an empty/placeholder state.
import { KeyRound } from "lucide-react";
import { usePin } from "@/state/PinProvider";
import { formatPin } from "@/services/pinService";
import { haptic } from "@/lib/haptics";

interface Props {
  className?: string;
}

export function PinButton({ className = "" }: Props) {
  const { pin, openPinSheet } = usePin();
  if (!pin) return null;

  return (
    <button
      type="button"
      onClick={() => {
        haptic("light");
        openPinSheet();
      }}
      aria-label={`Your PIN ${formatPin(pin)}. Tap to view or share.`}
      className={`inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[13px] font-semibold tracking-tight text-white/90 backdrop-blur-2xl transition-all hover:border-white/20 hover:bg-white/[0.08] active:scale-[0.97] ${className}`}
    >
      <KeyRound className="h-3.5 w-3.5 text-white/70" strokeWidth={2} aria-hidden />
      <span className="tabular-nums">{formatPin(pin)}</span>
    </button>
  );
}
