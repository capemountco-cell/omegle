// Displays the current session PIN on the searching screen with a Copy
// action and a "Join by PIN" entry point. Sits below the main searching
// state so it never competes with primary matchmaking.
import { useState } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { formatPin } from "@/services/pinService";
import { haptic } from "@/lib/haptics";

interface Props {
  pin: string | null;
  onJoinByPin: () => void;
}

export function SessionPinCard({ pin, onJoinByPin }: Props) {
  const [copied, setCopied] = useState(false);

  const copyPin = async () => {
    if (!pin) return;
    try {
      await navigator.clipboard.writeText(pin);
      setCopied(true);
      haptic("light");
      toast.success("PIN copied");
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Couldn't copy PIN");
    }
  };

  return (
    <div className="w-full max-w-sm animate-float-up">
      <div className="rounded-3xl border border-white/10 bg-white/[0.035] p-4 backdrop-blur-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/45">
              Your PIN
            </p>
            <p className="mt-1 font-mono text-[26px] font-semibold tabular-nums tracking-[0.14em] text-white">
              {pin ? formatPin(pin) : "— — —"}
            </p>
            <p className="mt-1.5 text-[12px] leading-snug text-white/50">
              Share this so someone can request to join you.
            </p>
          </div>
          <button
            type="button"
            onClick={copyPin}
            disabled={!pin}
            aria-label="Copy PIN"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-white/75 transition-all hover:bg-white/[0.09] hover:text-white active:scale-95 disabled:opacity-40"
          >
            {copied ? (
              <Check className="h-4 w-4" strokeWidth={2.25} />
            ) : (
              <Copy className="h-3.5 w-3.5" strokeWidth={2} />
            )}
          </button>
        </div>
        <button
          type="button"
          onClick={onJoinByPin}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-4 py-2.5 text-[13px] font-medium text-white/85 transition-all hover:bg-white/[0.09] hover:text-white active:scale-[0.98]"
        >
          <KeyRound className="h-3.5 w-3.5" strokeWidth={2} />
          Join by PIN
        </button>
      </div>
    </div>
  );
}
