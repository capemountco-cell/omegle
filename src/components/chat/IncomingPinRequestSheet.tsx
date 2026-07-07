// Incoming PIN request sheet — shown to the target when someone requests
// to join by PIN. Consent-first: accept or decline within 30s, otherwise
// the request auto-expires and both users stay in their existing state.
import { useEffect, useState } from "react";
import { Globe2, UserPlus } from "lucide-react";
import type { IncomingPinRequest } from "@/services/pinService";
import { Sheet } from "./Sheet";
import { GlassButton } from "./GlassButton";
import { haptic } from "@/lib/haptics";

interface Props {
  request: IncomingPinRequest | null;
  onAccept: () => void;
  onDecline: () => void;
  onDismiss: () => void;
}

export function IncomingPinRequestSheet({ request, onAccept, onDecline, onDismiss }: Props) {
  const [countdown, setCountdown] = useState(30);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);

  useEffect(() => {
    if (!request) return;
    haptic("medium");
    setBusy(null);
    const tick = () => setCountdown(Math.max(0, Math.ceil((request.expiresAt - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [request]);

  const accept = async () => {
    if (!request) return;
    setBusy("accept");
    try {
      await onAccept();
    } finally {
      setBusy(null);
    }
  };
  const decline = async () => {
    if (!request) return;
    setBusy("decline");
    try {
      await onDecline();
    } finally {
      setBusy(null);
    }
  };

  const country = request?.requesterCountry || "Somewhere";
  const age = request?.requesterAgeRange;
  const interests = request?.requesterInterests ?? [];

  return (
    <Sheet
      open={!!request}
      onClose={onDismiss}
      dismissable={false}
      labelledBy="pin-in-title"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06]">
          <UserPlus className="h-5 w-5 text-white" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="pin-in-title" className="text-[17px] font-semibold text-white">
            Someone wants to join you
          </h3>
          <p className="mt-1 text-[13px] leading-snug text-white/55">
            They entered your PIN. Accept to start a call, or decline.
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
        <div className="flex items-center gap-2 text-[12px] text-white/70">
          <Globe2 className="h-3.5 w-3.5 shrink-0 text-white/60" strokeWidth={2} />
          <span>{country}</span>
          {age && (
            <>
              <span className="text-white/25">·</span>
              <span className="text-white/60">{age}</span>
            </>
          )}
        </div>
        {interests.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {interests.slice(0, 6).map((i) => (
              <span
                key={i}
                className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] text-white/70"
              >
                {i}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mt-2 text-center text-[11px] tabular-nums text-white/40">
        Auto-declines in {countdown}s
      </div>

      <div className="mt-3 flex gap-2">
        <GlassButton
          variant="secondary"
          className="flex-1"
          onClick={decline}
          disabled={busy !== null}
        >
          Decline
        </GlassButton>
        <GlassButton className="flex-1" onClick={accept} disabled={busy !== null}>
          Accept
        </GlassButton>
      </div>
      <p className="mt-3 text-center text-[11px] text-white/40">
        PIN requests are always optional. You choose who joins.
      </p>
    </Sheet>
  );
}
