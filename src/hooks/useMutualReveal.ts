// Mutual Reveal orchestration. Consent-first: coins are only charged after
// the peer confirms receipt (reveal:ack), and any decline/expiry/disconnect
// refunds automatically.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PREMIUM_ACTIONS } from "@/lib/coinPacks";
import type { SignalingAdapter, SignalMessage } from "@/services/supabaseSignalingService";
import type { CameraMode } from "@/lib/cameraMode";
import { useWallet } from "@/state/WalletProvider";
import { haptic } from "@/lib/haptics";
import type { RevealSheetState } from "@/components/chat/MutualRevealSheet";

// Timeouts.
const ACK_TIMEOUT_MS = 8_000; // If we never hear ack the peer is likely gone.
const DECISION_TIMEOUT_MS = 30_000; // Time the receiver has to accept/decline.
const REVEAL_COUNTDOWN_SEC = 3;

interface Args {
  /** Signaling adapter for the current match; null when idle. */
  signaling: SignalingAdapter | null;
  selfId: string | null;
  peerId: string | null;
  matchId: string | null;
  /** True during an active connected call. Reset when a new match starts. */
  active: boolean;
  onReveal: (mode: CameraMode) => void;
}

const COST = PREMIUM_ACTIONS.mutual_reveal.cost;

export function useMutualReveal({
  signaling,
  selfId,
  peerId,
  matchId,
  active,
  onReveal,
}: Args) {
  const { spend, refund, openPaywall } = useWallet();
  const [state, setState] = useState<RevealSheetState>({ kind: "hidden" });
  const requestIdRef = useRef<string | null>(null);
  const roleRef = useRef<"sender" | "receiver" | null>(null);
  const chargedRef = useRef(false);
  const timersRef = useRef<{ ack?: number; decision?: number; countdown?: number }>({});

  const clearTimers = useCallback(() => {
    const t = timersRef.current;
    if (t.ack) window.clearTimeout(t.ack);
    if (t.decision) window.clearInterval(t.decision);
    if (t.countdown) window.clearInterval(t.countdown);
    timersRef.current = {};
  }, []);

  const reset = useCallback(() => {
    clearTimers();
    requestIdRef.current = null;
    roleRef.current = null;
    chargedRef.current = false;
  }, [clearTimers]);

  const refundIfCharged = useCallback(
    async (reason: string) => {
      if (!chargedRef.current) return;
      chargedRef.current = false;
      try {
        await refund({
          amount: COST,
          reason,
          metadata: { match_id: matchId, request_id: requestIdRef.current },
        });
      } catch (err) {
        console.error("[reveal] refund failed", err);
        toast.error("We couldn't refund your coins — please contact support.");
      }
    },
    [refund, matchId],
  );

  // Countdown helper — 3, 2, 1 then flip camera.
  const startCountdown = useCallback(() => {
    let s = REVEAL_COUNTDOWN_SEC;
    setState({ kind: "countdown", secondsLeft: s });
    haptic("light");
    timersRef.current.countdown = window.setInterval(() => {
      s -= 1;
      if (s <= 0) {
        window.clearInterval(timersRef.current.countdown);
        timersRef.current.countdown = undefined;
        haptic("heavy");
        onReveal("open");
        setState({ kind: "hidden" });
        reset();
      } else {
        haptic("light");
        setState({ kind: "countdown", secondsLeft: s });
      }
    }, 1000);
  }, [onReveal, reset]);

  const startDecisionTimer = useCallback(
    (role: "sender" | "receiver") => {
      let left = Math.floor(DECISION_TIMEOUT_MS / 1000);
      setState(
        role === "sender"
          ? { kind: "awaiting_response", secondsLeft: left }
          : { kind: "incoming", secondsLeft: left },
      );
      timersRef.current.decision = window.setInterval(() => {
        left -= 1;
        if (left <= 0) {
          window.clearInterval(timersRef.current.decision);
          timersRef.current.decision = undefined;
          if (role === "sender") {
            void refundIfCharged("mutual_reveal_expired");
          }
          setState({ kind: "expired" });
          reset();
        } else {
          setState(
            role === "sender"
              ? { kind: "awaiting_response", secondsLeft: left }
              : { kind: "incoming", secondsLeft: left },
          );
        }
      }, 1000);
    },
    [refundIfCharged, reset],
  );

  // Subscribe to reveal signals.
  useEffect(() => {
    if (!signaling || !selfId || !peerId) return;
    const off = signaling.onMessage((msg: SignalMessage) => {
      if (!("id" in msg) || msg.from !== peerId) return;

      if (msg.type === "reveal:request") {
        // Only accept a new incoming request if we're idle.
        if (state.kind !== "hidden") return;
        haptic("medium");
        requestIdRef.current = msg.id;
        roleRef.current = "receiver";
        // Ack receipt so sender can charge.
        signaling.send({
          type: "reveal:ack",
          from: selfId,
          to: peerId,
          id: msg.id,
        });
        startDecisionTimer("receiver");
        return;
      }

      if (msg.id !== requestIdRef.current) return;

      if (msg.type === "reveal:ack" && roleRef.current === "sender") {
        if (chargedRef.current) return;
        window.clearTimeout(timersRef.current.ack);
        timersRef.current.ack = undefined;
        // Charge only now that we know the request was delivered.
        void (async () => {
          const next = await spend({
            amount: COST,
            reason: "mutual_reveal_request",
            metadata: { match_id: matchId, request_id: msg.id },
          });
          if (next === null) {
            // Shouldn't happen — we pre-checked balance in send() — but be safe.
            openPaywall("Mutual Reveal", COST);
            signaling.send({
              type: "reveal:cancel",
              from: selfId,
              to: peerId,
              id: msg.id,
            });
            setState({ kind: "hidden" });
            reset();
            return;
          }
          chargedRef.current = true;
          startDecisionTimer("sender");
        })();
      } else if (msg.type === "reveal:accept") {
        // Either side may receive this. Sender keeps charge, both count down.
        clearTimers();
        startCountdown();
      } else if (msg.type === "reveal:decline") {
        if (roleRef.current === "sender") {
          void refundIfCharged("mutual_reveal_declined");
        }
        setState({ kind: "declined" });
        clearTimers();
      } else if (msg.type === "reveal:cancel") {
        // Sender bailed before we responded.
        setState({ kind: "hidden" });
        reset();
      }
    });
    return off;
  }, [
    signaling,
    selfId,
    peerId,
    matchId,
    state.kind,
    spend,
    refundIfCharged,
    startCountdown,
    startDecisionTimer,
    clearTimers,
    reset,
    openPaywall,
  ]);

  // Reset when the match ends / changes.
  useEffect(() => {
    if (!active) {
      // If sender was mid-flight and never got ack, they were never charged.
      // If they were charged and peer never responded, refund now.
      if (state.kind === "awaiting_response") {
        void refundIfCharged("mutual_reveal_peer_left");
      }
      setState({ kind: "hidden" });
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, matchId]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const send = useCallback(async () => {
    if (!signaling || !selfId || !peerId || !matchId) return;
    if (state.kind !== "hidden") return;
    // Pre-flight balance check — pop the paywall before we spam signaling.
    // The actual charge happens on ack.
    const { getBalance } = await import("@/lib/wallet");
    try {
      const bal = await getBalance();
      if (bal < COST) {
        openPaywall("Mutual Reveal", COST);
        return;
      }
    } catch {
      /* proceed — worst case spend() returns insufficient_funds and we bail */
    }

    haptic("medium");
    const id = `${matchId}:${Date.now()}`;
    requestIdRef.current = id;
    roleRef.current = "sender";
    chargedRef.current = false;
    setState({ kind: "awaiting_ack" });
    signaling.send({
      type: "reveal:request",
      from: selfId,
      to: peerId,
      id,
    });
    // If we never hear ack, peer likely disconnected — silently close.
    timersRef.current.ack = window.setTimeout(() => {
      if (chargedRef.current) return;
      toast("The other person may have left — you weren't charged.");
      setState({ kind: "hidden" });
      reset();
    }, ACK_TIMEOUT_MS);
  }, [signaling, selfId, peerId, matchId, state.kind, openPaywall, reset]);

  const accept = useCallback(() => {
    if (!signaling || !selfId || !peerId) return;
    if (roleRef.current !== "receiver" || !requestIdRef.current) return;
    haptic("medium");
    signaling.send({
      type: "reveal:accept",
      from: selfId,
      to: peerId,
      id: requestIdRef.current,
    });
    clearTimers();
    startCountdown();
  }, [signaling, selfId, peerId, clearTimers, startCountdown]);

  const decline = useCallback(() => {
    if (!signaling || !selfId || !peerId || !requestIdRef.current) return;
    haptic("light");
    signaling.send({
      type: "reveal:decline",
      from: selfId,
      to: peerId,
      id: requestIdRef.current,
    });
    setState({ kind: "declined" });
    clearTimers();
  }, [signaling, selfId, peerId, clearTimers]);

  const cancel = useCallback(() => {
    if (!signaling || !selfId || !peerId || !requestIdRef.current) return;
    signaling.send({
      type: "reveal:cancel",
      from: selfId,
      to: peerId,
      id: requestIdRef.current,
    });
    void refundIfCharged("mutual_reveal_cancelled");
    setState({ kind: "hidden" });
    reset();
  }, [signaling, selfId, peerId, refundIfCharged, reset]);

  const close = useCallback(() => {
    setState({ kind: "hidden" });
    reset();
  }, [reset]);

  return { state, send, accept, decline, cancel, close };
}
