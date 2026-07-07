// The canonical PIN sheet — always shows the active session PIN with a Copy
// action and a "Join by PIN" entry point. Opened from the header PIN button or
// the searching screen. Because a valid session always has a PIN, this never
// shows placeholder dashes in normal use.
import { useState } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { formatPin } from "@/services/pinService";
import { haptic } from "@/lib/haptics";
import { Sheet } from "./Sheet";
import { GlassButton } from "./GlassButton";

interface Props {
  open: boolean;
  pin: string | null;
  onClose: () => void;
  onJoinByPin: () => void;
}

export function PinSheet({ open, pin, onClose, onJoinByPin }: Props) {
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
    <Sheet open={open} onClose={onClose} labelledBy="pin-sheet-title" showClose>
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06]">
          <KeyRound className="h-5 w-5 text-white" strokeWidth={1.75} />
        </span>
        <div>
          <h3 id="pin-sheet-title" className="text-[17px] font-semibold text-white">
            Your PIN
          </h3>
          <p className="mt-0.5 text-[13px] text-white/55">
            Share it so someone can connect with you directly.
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-col items-center rounded-3xl border border-white/10 bg-white/[0.035] py-6">
        <p className="font-mono text-[38px] font-semibold tabular-nums tracking-[0.16em] text-white">
          {pin ? formatPin(pin) : "· · ·   · · ·"}
        </p>
        <button
          type="button"
          onClick={copyPin}
          disabled={!pin}
          className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-4 py-2 text-[13px] font-medium text-white/85 transition-all hover:bg-white/[0.09] hover:text-white active:scale-[0.98] disabled:opacity-40"
        >
          {copied ? (
            <Check className="h-4 w-4" strokeWidth={2.25} />
          ) : (
            <Copy className="h-3.5 w-3.5" strokeWidth={2} />
          )}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      <GlassButton className="mt-3 w-full" onClick={onJoinByPin}>
        <KeyRound className="h-4 w-4" strokeWidth={2} />
        Join by PIN
      </GlassButton>
      <p className="mt-3 text-center text-[11px] text-white/40">
        Your PIN stays the same for this whole session.
      </p>
    </Sheet>
  );
}
