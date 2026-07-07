// Mutual Reveal — the flagship consent-based premium action.
//
// Flow (see also useMutualReveal hook):
//  1. Sender taps "Request Mutual Reveal" in the in-call PremiumActionsMenu.
//     -> broadcasts reveal:request over the match signaling channel and
//        shows this sheet in "awaiting_ack" state.
//  2. Receiver's client receives request, auto-broadcasts reveal:ack and
//     shows this sheet in "incoming" state (accept / decline).
//  3. Sender receives reveal:ack -> charge 10 coins (via WalletProvider).
//     Sheet flips to "awaiting_response".
//  4a. Receiver taps Accept -> both flip to a 3-2-1 countdown, then both
//      switch camera mode to "open".
//  4b. Receiver taps Decline -> both close, sender is refunded 10 coins.
//  4c. Timeout without response -> both close, sender is refunded.
//  4d. Peer disconnect before ack -> sender never charged.
import { useEffect, useState } from "react";
import { Check, Eye, Loader2, Shield, X as XIcon } from "lucide-react";
import { GlassButton } from "./GlassButton";
import { Sheet } from "./Sheet";

export type RevealSheetState =
  | { kind: "hidden" }
  | { kind: "awaiting_ack" }
  | { kind: "awaiting_response"; secondsLeft: number }
  | { kind: "incoming"; secondsLeft: number }
  | { kind: "countdown"; secondsLeft: number }
  | { kind: "declined" }
  | { kind: "expired" };

interface Props {
  state: RevealSheetState;
  onCancel: () => void;
  onAccept: () => void;
  onDecline: () => void;
  onClose: () => void;
}

export function MutualRevealSheet({
  state,
  onCancel,
  onAccept,
  onDecline,
  onClose,
}: Props) {
  const open = state.kind !== "hidden";

  // Auto-close terminal states after a beat.
  useEffect(() => {
    if (state.kind === "declined" || state.kind === "expired") {
      const t = setTimeout(onClose, 1800);
      return () => clearTimeout(t);
    }
  }, [state.kind, onClose]);

  return (
    <Sheet
      open={open}
      onClose={
        state.kind === "awaiting_ack" ||
        state.kind === "awaiting_response" ||
        state.kind === "incoming" ||
        state.kind === "countdown"
          ? undefined
          : onClose
      }
      dismissable={
        state.kind !== "awaiting_ack" &&
        state.kind !== "awaiting_response" &&
        state.kind !== "incoming" &&
        state.kind !== "countdown"
      }
      labelledBy="reveal-title"
    >
      <div className="mb-4 flex items-center gap-3">
        <div
          className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-300/25 bg-emerald-300/10"
          style={{ boxShadow: "var(--orbit-glow)" }}
        >
          <Eye className="h-5 w-5 text-emerald-200" strokeWidth={1.75} />
        </div>
        <div>
          <h3 id="reveal-title" className="text-lg font-semibold tracking-tight text-white">
            {state.kind === "incoming"
              ? "They want to reveal — together"
              : "Mutual Reveal"}
          </h3>
          <p className="text-xs text-white/55">
            Both cameras turn on at the same time.
          </p>
        </div>
      </div>

      {state.kind === "awaiting_ack" && (
        <Body
          icon={<Loader2 className="h-5 w-5 animate-spin text-white/70" />}
          title="Sending request…"
          sub="Waiting for the other person's device to receive your request."
        >
          <GlassButton
            variant="secondary"
            className="w-full"
            onClick={onCancel}
          >
            Cancel request
          </GlassButton>
        </Body>
      )}

      {state.kind === "awaiting_response" && (
        <Body
          icon={<Shield className="h-5 w-5 text-white/70" strokeWidth={1.75} />}
          title="Waiting for their response…"
          sub={`They have ${state.secondsLeft}s to accept or decline. You'll be refunded if they don't respond.`}
        >
          <GlassButton
            variant="secondary"
            className="w-full"
            onClick={onCancel}
          >
            Cancel request
          </GlassButton>
        </Body>
      )}

      {state.kind === "incoming" && (
        <Body
          icon={<Eye className="h-5 w-5 text-emerald-200" strokeWidth={1.75} />}
          title="Reveal your camera together?"
          sub={`Both of you will switch off Privacy Mode at the same moment. ${state.secondsLeft}s to decide — declining costs nothing.`}
        >
          <div className="flex gap-2">
            <GlassButton
              variant="secondary"
              className="flex-1"
              onClick={onDecline}
            >
              <XIcon className="h-4 w-4" strokeWidth={2} />
              Decline
            </GlassButton>
            <GlassButton className="flex-1" onClick={onAccept}>
              <Check className="h-4 w-4" strokeWidth={2.25} />
              Accept
            </GlassButton>
          </div>
        </Body>
      )}

      {state.kind === "countdown" && (
        <div className="flex flex-col items-center gap-4 py-6">
          <div
            className="relative flex h-24 w-24 items-center justify-center rounded-full border border-emerald-300/30 bg-emerald-300/[0.08]"
            style={{ boxShadow: "var(--orbit-glow)" }}
          >
            <span
              key={state.secondsLeft}
              className="text-4xl font-semibold tabular-nums text-white animate-scale-in"
            >
              {state.secondsLeft}
            </span>
          </div>
          <p className="text-center text-[14px] text-white/70">
            Cameras revealing in {state.secondsLeft}…
          </p>
        </div>
      )}

      {state.kind === "declined" && (
        <Body
          icon={<XIcon className="h-5 w-5 text-white/60" strokeWidth={1.75} />}
          title="They chose to stay private"
          sub="Your 10 coins were refunded."
        />
      )}

      {state.kind === "expired" && (
        <Body
          icon={<XIcon className="h-5 w-5 text-white/60" strokeWidth={1.75} />}
          title="No response"
          sub="Your 10 coins were refunded."
        />
      )}
    </Sheet>
  );
}

function Body({
  icon,
  title,
  sub,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  sub: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
        <span className="mt-0.5">{icon}</span>
        <div className="flex-1">
          <p className="text-[15px] font-medium text-white">{title}</p>
          <p className="mt-1 text-[13px] leading-relaxed text-white/60">
            {sub}
          </p>
        </div>
      </div>
      {children}
    </div>
  );
}
