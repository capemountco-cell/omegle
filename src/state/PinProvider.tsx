// Session-wide PIN state.
//
// The PIN is a property of the guest SESSION, not of the matchmaking flow, so
// it lives here — above every screen — and survives idle / searching / matched
// / connecting / connected / ended transitions. It's generated once (the first
// time a guest session exists) and never regenerated for the life of the
// session.
//
// This provider also owns ALL PIN request handling globally:
//   * inbound requests surface an Accept/Decline sheet from anywhere,
//   * accepting connects DIRECTLY (skips matchmaking),
//   * if the user is busy in a call, the request is auto-declined so the
//     requester gets a clean "unavailable" instead of a silent failure.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  getPinService,
  type IncomingPinRequest,
  type OutboundPinRequest,
} from "@/services/pinService";
import type { MatchResult } from "@/services/supabaseMatchmakingService";
import type { GuestIdentity } from "@/services/guestRegistration";
import { onIdentity } from "@/services/guestRegistration";
import type { ChatState } from "@/hooks/useVideoChat";
import { PinSheet } from "@/components/chat/PinSheet";
import { JoinByPinSheet } from "@/components/chat/JoinByPinSheet";
import { IncomingPinRequestSheet } from "@/components/chat/IncomingPinRequestSheet";

interface PinContextValue {
  /** The active session PIN (raw 6 digits), or null before a session exists. */
  pin: string | null;
  /** Open the PIN sheet (view / copy / join-by-PIN). */
  openPinSheet: () => void;
  /** Open the "Join by PIN" entry directly. */
  openJoinByPin: () => void;
}

const PinContext = createContext<PinContextValue | null>(null);

export function usePin(): PinContextValue {
  const ctx = useContext(PinContext);
  if (!ctx) throw new Error("usePin must be used inside <PinProvider>");
  return ctx;
}

interface Props {
  children: ReactNode;
  /** Current chat state — drives availability for inbound PIN requests. */
  chatState: ChatState;
  /** True when a camera stream is ready (required to connect on accept). */
  streamReady: boolean;
  /** Connect directly to a match (PIN accept) — bypasses matchmaking. */
  onDirectConnect: (match: MatchResult) => void;
}

// Busy states — the user is already in a live call and we must NOT hijack it
// with a PIN-initiated connect. Any other state (idle/ended/error/searching)
// is fair game: connectToMatch tears down the matcher first, so racing the
// matchmaking `matched` broadcast is safe and — critically — this is the
// reliable path when only the pin channel delivers (broadcasts are not
// backlogged, so the matcher can miss its own event).
const BUSY: ChatState[] = ["matched", "connecting", "connected"];
const canConnectNow = (s: ChatState) => !BUSY.includes(s);

export function PinProvider({
  children,
  chatState,
  streamReady,
  onDirectConnect,
}: Props) {
  const service = getPinService();
  const [pin, setPin] = useState<string | null>(() => service.getPin());
  const [incoming, setIncoming] = useState<IncomingPinRequest | null>(null);
  const [outbound, setOutbound] = useState<OutboundPinRequest | null>(null);
  const [pinSheetOpen, setPinSheetOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  // Keep latest volatile values in refs so realtime callbacks aren't stale.
  const chatStateRef = useRef(chatState);
  const streamReadyRef = useRef(streamReady);
  const connectRef = useRef(onDirectConnect);
  useEffect(() => {
    chatStateRef.current = chatState;
  }, [chatState]);
  useEffect(() => {
    streamReadyRef.current = streamReady;
  }, [streamReady]);
  useEffect(() => {
    connectRef.current = onDirectConnect;
  }, [onDirectConnect]);

  const isBusy = useCallback(
    () =>
      chatStateRef.current === "matched" ||
      chatStateRef.current === "connecting" ||
      chatStateRef.current === "connected",
    [],
  );

  // Attach the PIN service as soon as an identity exists, and re-attach if the
  // session ever changes. Ensures a PIN is generated and available everywhere.
  useEffect(() => {
    let alive = true;
    const attach = (id: GuestIdentity) => {
      service
        .attach(id)
        .then((p) => {
          if (alive) setPin(p);
        })
        .catch((err) => console.error("[pin] attach failed", err));
    };
    const off = onIdentity(attach);
    return () => {
      alive = false;
      off();
    };
  }, [service]);

  // Global request/response subscription.
  useEffect(() => {
    const unsub = service.subscribe({
      onIncoming: (req) => {
        // Auto-decline if we're mid-call, or can't actually connect.
        if (isBusy() || !streamReadyRef.current) {
          void service.respond(req.requestId, false).catch(() => {});
          return;
        }
        setIncoming(req);
      },
      onResponse: (rid, status, match) => {
        setOutbound((cur) => (cur?.requestId === rid ? null : cur));
        if (status === "accepted") {
          setJoinOpen(false);
          setPinSheetOpen(false);
          // Always drive the connect from the pin channel unless we're already
          // in a live call. Realtime broadcasts have no backlog, so the
          // matchmaking `matched` event can be missed — this path is the
          // reliable one for PIN-initiated matches. connectToMatch tears down
          // any in-flight matcher first, so racing is safe.
          if (canConnectNow(chatStateRef.current) && match) {
            connectRef.current(match);
          }
        } else if (status === "declined") {
          toast("Request declined.");
          setJoinOpen(false);
        } else if (status === "expired") {
          toast("Request expired.");
          setJoinOpen(false);
        } else if (status === "cancelled") {
          setJoinOpen(false);
        }
      },
    });
    return unsub;
  }, [service, isBusy]);

  // Auto-expire an unanswered inbound request.
  useEffect(() => {
    if (!incoming) return;
    const remaining = Math.max(0, incoming.expiresAt - Date.now());
    const t = setTimeout(
      () =>
        setIncoming((cur) =>
          cur?.requestId === incoming.requestId ? null : cur,
        ),
      remaining,
    );
    return () => clearTimeout(t);
  }, [incoming]);

  // Auto-expire an unanswered outbound request.
  useEffect(() => {
    if (!outbound) return;
    const remaining = Math.max(0, outbound.expiresAt - Date.now());
    const t = setTimeout(() => {
      setOutbound((cur) => {
        if (cur?.requestId !== outbound.requestId) return cur;
        toast("Request expired.");
        setJoinOpen(false);
        return null;
      });
    }, remaining);
    return () => clearTimeout(t);
  }, [outbound]);

  const requestJoin = useCallback(
    async (rawPin: string) => {
      const res = await service.requestJoin(rawPin);
      setOutbound(res);
    },
    [service],
  );

  const acceptIncoming = useCallback(async () => {
    const req = incoming;
    if (!req) return;
    try {
      const res = await service.respond(req.requestId, true);
      setIncoming(null);
      if (res.status !== "accepted") {
        toast("They're no longer available.");
        return;
      }
      // If we're searching, let the matchmaking listener connect us. Otherwise
      // connect directly using the requester's details from the request.
      if (AVAILABLE.includes(chatStateRef.current) && res.matchId) {
        connectRef.current({
          matchId: res.matchId,
          peerId: req.requesterSessionId,
          isCaller: false,
          peerFilters: {
            country: req.requesterCountry ?? undefined,
            ageRange: (req.requesterAgeRange ?? undefined) as never,
            interests: req.requesterInterests,
          },
          sharedInterests: [],
        });
      }
    } catch (err) {
      setIncoming(null);
      toast(err instanceof Error ? err.message : "Couldn't accept that request.");
    }
  }, [incoming, service]);

  const declineIncoming = useCallback(async () => {
    const req = incoming;
    if (!req) return;
    setIncoming(null);
    try {
      await service.respond(req.requestId, false);
    } catch {
      /* ignore */
    }
  }, [incoming, service]);

  const cancelOutbound = useCallback(async () => {
    if (!outbound) return;
    await service.cancelOutbound(outbound.requestId);
    setOutbound(null);
    setJoinOpen(false);
  }, [outbound, service]);

  const value = useMemo<PinContextValue>(
    () => ({
      pin,
      openPinSheet: () => setPinSheetOpen(true),
      openJoinByPin: () => {
        setPinSheetOpen(false);
        setJoinOpen(true);
      },
    }),
    [pin],
  );

  return (
    <PinContext.Provider value={value}>
      {children}

      <PinSheet
        open={pinSheetOpen}
        pin={pin}
        onClose={() => setPinSheetOpen(false)}
        onJoinByPin={() => {
          setPinSheetOpen(false);
          setJoinOpen(true);
        }}
      />

      <JoinByPinSheet
        open={joinOpen}
        pending={!!outbound}
        pendingUntil={outbound?.expiresAt ?? null}
        onClose={() => setJoinOpen(false)}
        onSubmit={requestJoin}
        onCancelPending={cancelOutbound}
      />

      <IncomingPinRequestSheet
        request={incoming}
        onAccept={acceptIncoming}
        onDecline={declineIncoming}
        onDismiss={() => setIncoming(null)}
      />
    </PinContext.Provider>
  );
}
