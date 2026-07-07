// "Join by PIN" bottom sheet — a 6-digit numeric entry that sends a direct
// join request to another guest session. Handles input, validation, the
// pending "Request sent" state, and error messaging from the RPC.
import { useEffect, useRef, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { Sheet } from "./Sheet";
import { GlassButton } from "./GlassButton";
import { haptic } from "@/lib/haptics";
import { formatPin } from "@/services/pinService";

interface Props {
  open: boolean;
  pending: boolean;
  pendingUntil?: number | null;
  onClose: () => void;
  onSubmit: (pin: string) => Promise<void>;
  onCancelPending?: () => void;
}

export function JoinByPinSheet({
  open,
  pending,
  pendingUntil,
  onClose,
  onSubmit,
  onCancelPending,
}: Props) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(30);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && !pending) {
      setPin("");
      setError(null);
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open, pending]);

  useEffect(() => {
    if (!pending || !pendingUntil) return;
    const tick = () => setCountdown(Math.max(0, Math.ceil((pendingUntil - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [pending, pendingUntil]);

  const handleSubmit = async () => {
    const clean = pin.replace(/\D/g, "");
    if (clean.length !== 6) {
      setError("Enter all 6 digits.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      haptic("medium");
      await onSubmit(clean);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet open={open} onClose={pending ? undefined : onClose} labelledBy="join-pin-title" showClose={!pending} dismissable={!pending}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06]">
          <KeyRound className="h-5 w-5 text-white" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="join-pin-title" className="text-[17px] font-semibold text-white">
            {pending ? "Request sent" : "Join by PIN"}
          </h3>
          <p className="mt-1 text-[13px] leading-snug text-white/55">
            {pending
              ? "Waiting for them to accept your request."
              : "Enter the 6-digit PIN they shared with you."}
          </p>
        </div>
      </div>

      {pending ? (
        <div className="mt-5 space-y-4">
          <div className="flex items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] py-6">
            <Loader2 className="h-5 w-5 animate-spin text-white/70" strokeWidth={1.75} />
            <span className="text-[14px] text-white/70 tabular-nums">
              {countdown > 0 ? `${countdown}s` : "expiring…"}
            </span>
          </div>
          <p className="text-center text-[12px] text-white/45">
            PIN requests are always optional. They choose whether to join.
          </p>
          <GlassButton variant="secondary" className="w-full" onClick={onCancelPending}>
            Cancel request
          </GlassButton>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          <label htmlFor="pin-input" className="sr-only">
            6-digit PIN
          </label>
          <input
            id="pin-input"
            ref={inputRef}
            type="tel"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={7}
            value={formatPin(pin)}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
              setPin(digits);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleSubmit();
            }}
            placeholder="— — —   — — —"
            className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-4 text-center font-mono text-[26px] font-semibold tracking-[0.2em] tabular-nums text-white placeholder:text-white/20 focus:border-white/25 focus:outline-none"
          />
          {error && <p className="text-center text-[13px] text-red-300/90">{error}</p>}
          <GlassButton
            className="w-full"
            onClick={handleSubmit}
            disabled={submitting || pin.replace(/\D/g, "").length !== 6}
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send request"}
          </GlassButton>
          <p className="text-center text-[11px] text-white/40">
            PIN requests are always optional. You choose who joins.
          </p>
        </div>
      )}
    </Sheet>
  );
}
