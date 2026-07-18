// State machine + orchestration for the whole chat lifecycle.
// Backed by Supabase RPCs + Realtime broadcast. UI stays presentational.
//
// The server (`active_matches`) is the single authoritative source of truth for
// "am I in a match". This hook mirrors that into a `ChatState` and — crucially —
// releases the server match on EVERY teardown path (cancel, error, failed
// connect, unmount, next). Combined with the self-healing `join_queue`, that is
// what keeps `already_in_match` from ever surfacing during normal use.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { GuestFilters } from "@/lib/guestSession";
import {
  incrementChatsStarted,
  pushInterestCombo,
} from "@/lib/guestSession";
import type { CameraMode } from "@/lib/cameraMode";
import {
  buildOutgoingStream,
  type OutgoingStreamHandle,
} from "@/services/cameraModeService";
import {
  registerGuest,
  getCachedIdentity,
  type GuestIdentity,
} from "@/services/guestRegistration";
import {
  SupabaseMatchmaker,
  type MatchResult,
} from "@/services/supabaseMatchmakingService";
import {
  createSignalingAdapter,
  type SignalingAdapter,
} from "@/services/supabaseSignalingService";
import { WebRTCSession } from "@/services/webRTCService";
import { attachPresence } from "@/services/presenceService";
import { getIceServers } from "@/lib/iceServers";

export type ChatState =
  | "idle"
  | "searching"
  | "matched"
  | "connecting"
  | "connected"
  | "ended"
  | "error";

export interface ChatContext {
  state: ChatState;
  errorMessage: string | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  match: MatchResult | null;
  searchStartedAt: number | null;
  /** True once a connection is taking unusually long (>8s) but still trying. */
  slowConnecting: boolean;
  cameraMode: CameraMode;
}

interface Args {
  localStream: MediaStream | null;
  filters: GuestFilters | null;
  cameraMode: CameraMode;
}

// Connection watchdog thresholds. After SLOW we surface reassuring copy but
// keep trying; after FAIL we give up on this peer and auto-return to search.
const CONNECT_SLOW_MS = 8_000;
const CONNECT_FAIL_MS = 20_000;

// A normal matchmaking failure is invisible: we auto-retry into searching. Only
// after this many CONSECUTIVE failures do we conclude matchmaking is genuinely
// unavailable and surface a full-screen error.
const MAX_AUTO_RETRIES = 4;
// Small breather between silent retries so we never hot-loop the backend.
const AUTO_RETRY_MS = 1_500;
// How long the recovery toasts stay up (~2s per spec).
const RECOVERY_TOAST_MS = 2_200;

/**
 * Genuinely unrecoverable problems that DO warrant a full-screen error:
 * camera/mic permission denied or unavailable, unsupported browser. Everything
 * else (queue errors, realtime hiccups, peers vanishing) is expected and
 * recovers silently.
 */
function isFatalError(raw: unknown): boolean {
  const msg = (raw instanceof Error ? raw.message : String(raw ?? "")).toLowerCase();
  return (
    msg.includes("camera") ||
    msg.includes("microphone") ||
    msg.includes("permission") ||
    msg.includes("notallowed") ||
    msg.includes("notfound") ||
    msg.includes("notreadable") ||
    msg.includes("unsupported") ||
    msg.includes("filters aren't ready") ||
    msg.includes("filters not ready")
  );
}

/** Friendly copy for the (rare) full-screen fatal error. Never a raw string. */
function fatalMessage(raw: unknown, exhaustedRetries: boolean): string {
  if (exhaustedRetries) {
    return "We're having trouble reaching matchmaking. Check your connection and try again.";
  }
  const msg = (raw instanceof Error ? raw.message : String(raw ?? "")).toLowerCase();
  if (msg.includes("camera") || msg.includes("notreadable") || msg.includes("notfound")) {
    return "We can't access your camera. Check your browser permissions and try again.";
  }
  if (msg.includes("microphone")) {
    return "We can't access your microphone. Check your browser permissions and try again.";
  }
  if (msg.includes("unsupported")) {
    return "This browser doesn't support video chat. Try a different browser.";
  }
  return "We hit a problem starting your camera. Check permissions and try again.";
}

export function useVideoChat({ localStream, filters, cameraMode }: Args) {
  const [ctx, setCtx] = useState<ChatContext>({
    state: "idle",
    errorMessage: null,
    localStream: null,
    remoteStream: null,
    match: null,
    searchStartedAt: null,
    slowConnecting: false,
    cameraMode,
  });

  const matcherRef = useRef<SupabaseMatchmaker | null>(null);
  const signalingRef = useRef<SignalingAdapter | null>(null);
  const rtcRef = useRef<WebRTCSession | null>(null);
  const identityRef = useRef<GuestIdentity | null>(null);
  const currentMatchRef = useRef<MatchResult | null>(null);
  const busyRef = useRef(false);
  const outgoingRef = useRef<OutgoingStreamHandle | null>(null);
  const connectTimersRef = useRef<{ slow?: number; fail?: number }>({});
  // Consecutive matchmaking failures. Reset the moment the backend proves
  // reachable (registration succeeds); only a sustained streak escalates to a
  // visible error.
  const matchmakingFailuresRef = useRef(0);
  const retryTimerRef = useRef<number | undefined>(undefined);

  const filtersRef = useRef(filters);
  const rawStreamRef = useRef(localStream);
  const cameraModeRef = useRef(cameraMode);
  const stateRef = useRef<ChatState>(ctx.state);
  const startSearchingRef = useRef<(o?: GuestFilters) => Promise<void>>();
  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);
  useEffect(() => {
    rawStreamRef.current = localStream;
  }, [localStream]);
  useEffect(() => {
    cameraModeRef.current = cameraMode;
    setCtx((c) => ({ ...c, cameraMode }));
  }, [cameraMode]);
  useEffect(() => {
    stateRef.current = ctx.state;
  }, [ctx.state]);

  // Reuse cached identity from prior visit.
  useMemo(() => {
    identityRef.current = getCachedIdentity();
    if (identityRef.current) attachPresence(identityRef.current);
    return null;
  }, []);

  const disposeOutgoing = useCallback(() => {
    outgoingRef.current?.cleanup();
    outgoingRef.current = null;
  }, []);

  const clearConnectTimers = useCallback(() => {
    const t = connectTimersRef.current;
    if (t.slow) window.clearTimeout(t.slow);
    if (t.fail) window.clearTimeout(t.fail);
    connectTimersRef.current = {};
  }, []);

  // Release the current server-side match so the authoritative state never
  // lingers. Idempotent — clears the local ref so double calls are no-ops.
  const releaseMatch = useCallback(() => {
    const id = identityRef.current;
    const m = currentMatchRef.current;
    currentMatchRef.current = null;
    if (!id || !m) return;
    void supabase
      .rpc("end_match", {
        p_session_id: id.sessionId,
        p_session_token: id.sessionToken,
        p_match_id: m.matchId,
      })
      .then(undefined, () => {
        /* best-effort; join_queue self-heals if this ever fails */
      });
  }, []);

  const teardownConnection = useCallback(() => {
    clearConnectTimers();
    rtcRef.current?.close();
    rtcRef.current = null;
    signalingRef.current?.disconnect();
    signalingRef.current = null;
    disposeOutgoing();
  }, [disposeOutgoing, clearConnectTimers]);

  const teardown = useCallback(() => {
    window.clearTimeout(retryTimerRef.current);
    void matcherRef.current?.cancel();
    matcherRef.current = null;
    releaseMatch();
    teardownConnection();
  }, [teardownConnection, releaseMatch]);

  // Auto-recover from a CONNECTION failure (peer vanished, handshake failed,
  // timed out). These are expected — slide straight back into searching with a
  // brief toast. Never an error page, never a manual retry.
  const recoverToSearch = useCallback((message?: string) => {
    if (message) toast(message, { duration: RECOVERY_TOAST_MS });
    void startSearchingRef.current?.();
  }, []);

  // Handle a MATCHMAKING failure (couldn't register / join / subscribe). Retry
  // silently a few times; only a genuine unrecoverable problem (camera/mic, or
  // matchmaking unreachable after several tries) escalates to a full screen.
  const handleMatchmakingFailure = useCallback((err: unknown) => {
    const fatal = isFatalError(err);
    const exhausted = matchmakingFailuresRef.current >= MAX_AUTO_RETRIES;
    if (fatal || exhausted) {
      setCtx((c) => ({
        ...c,
        state: "error",
        slowConnecting: false,
        errorMessage: fatalMessage(err, exhausted && !fatal),
      }));
      return;
    }
    // Stay on the (reassuring) searching UI and retry shortly — invisible.
    setCtx((c) => ({
      ...c,
      state: "searching",
      errorMessage: null,
      remoteStream: null,
      match: null,
      slowConnecting: false,
      localStream: c.localStream ?? rawStreamRef.current,
      searchStartedAt: c.searchStartedAt ?? Date.now(),
    }));
    window.clearTimeout(retryTimerRef.current);
    retryTimerRef.current = window.setTimeout(() => {
      void startSearchingRef.current?.();
    }, AUTO_RETRY_MS);
  }, []);

  const beginConnection = useCallback(
    async (
      match: MatchResult,
      outgoing: MediaStream,
      identity: GuestIdentity,
    ) => {
      currentMatchRef.current = match;
      setCtx((c) => ({ ...c, state: "matched", match, slowConnecting: false }));

      const signaling = createSignalingAdapter(match.matchId);
      signalingRef.current = signaling;
      await signaling.connect(identity.sessionId);

      setCtx((c) => ({ ...c, state: "connecting" }));

      // Resolve ICE servers (STUN + TURN relay) before opening the connection.
      const iceServers = await getIceServers();

      const rtc = new WebRTCSession({
        selfId: identity.sessionId,
        peerId: match.peerId,
        isCaller: match.isCaller,
        localStream: outgoing,
        iceServers,
        signaling,
        events: {
          onRemoteStream: (remote) => {
            if (rtcRef.current !== rtc) return;
            setCtx((c) => ({ ...c, remoteStream: remote }));
          },
          onConnectionState: (s) => {
            if (rtcRef.current !== rtc) return;
            if (s === "connected") {
              clearConnectTimers();
              matchmakingFailuresRef.current = 0;
              setCtx((c) => ({ ...c, state: "connected", slowConnecting: false }));
              void supabase.rpc("mark_connected", {
                p_session_id: identity.sessionId,
                p_session_token: identity.sessionToken,
                p_match_id: match.matchId,
              });
            } else if (s === "failed") {
              // Handshake failed — recover automatically, no error page.
              recoverToSearch("Couldn't connect this time. Finding someone else…");
            } else if (s === "disconnected" || s === "closed") {
              // If we were already connected this is a normal hang-up → post-chat.
              // If we never connected, the peer vanished mid-handshake (they
              // refreshed / closed / declined) → recover immediately, don't wait
              // out the watchdog and never show an error.
              if (stateRef.current === "connected") {
                setCtx((c) => ({ ...c, state: "ended", slowConnecting: false }));
              } else {
                recoverToSearch("They became unavailable. Looking for someone else…");
              }
            }
          },
        },
      });
      rtcRef.current = rtc;

      // Connection watchdog: reassure at 8s, auto-recover if never connected.
      connectTimersRef.current.slow = window.setTimeout(() => {
        if (rtcRef.current !== rtc) return;
        if (stateRef.current !== "connected") {
          setCtx((c) => ({ ...c, slowConnecting: true }));
        }
      }, CONNECT_SLOW_MS);
      connectTimersRef.current.fail = window.setTimeout(() => {
        if (rtcRef.current !== rtc) return;
        if (stateRef.current !== "connected") {
          recoverToSearch("Couldn't connect this time. Finding someone else…");
        }
      }, CONNECT_FAIL_MS);

      await rtc.start();
    },
    [clearConnectTimers, recoverToSearch],
  );

  const startSearching = useCallback(
    async (override?: GuestFilters) => {
      const currentFilters = override ?? filtersRef.current;
      if (override) filtersRef.current = override;
      const rawStream = rawStreamRef.current;
      if (!rawStream || !currentFilters) {
        // Camera/filters genuinely unavailable — this IS a fatal case.
        handleMatchmakingFailure(new Error("camera or filters aren't ready"));
        return;
      }
      // A user-initiated start (fresh filters) clears any prior failure streak.
      if (override) matchmakingFailuresRef.current = 0;
      // Always tear down any in-flight search/connection so callers (a "Refresh
      // search" tap, an auto-recover, a cancel) restart cleanly. teardown()
      // releases the server match too, so no ghost sessions survive.
      window.clearTimeout(retryTimerRef.current);
      teardown();
      busyRef.current = true;

      try {
        const identity = await registerGuest(currentFilters);
        // Registration succeeded → matchmaking backend is reachable. Any earlier
        // streak was transient; reset so it never escalates to an error screen.
        matchmakingFailuresRef.current = 0;
        identityRef.current = identity;
        attachPresence(identity);

        const outgoing = buildOutgoingStream(rawStream, cameraModeRef.current);
        outgoingRef.current = outgoing;

        setCtx({
          state: "searching",
          errorMessage: null,
          localStream: outgoing.stream,
          remoteStream: null,
          match: null,
          searchStartedAt: Date.now(),
          slowConnecting: false,
          cameraMode: cameraModeRef.current,
        });

        incrementChatsStarted();
        pushInterestCombo(currentFilters.interests);

        const matcher = new SupabaseMatchmaker();
        matcherRef.current = matcher;
        const match = await matcher.findMatch(identity, currentFilters);
        if (matcherRef.current !== matcher) return;

        await beginConnection(match, outgoing.stream, identity);
      } catch (err) {
        if ((err as Error)?.message === "cancelled") return;
        console.error("[chat] start error", err);
        // Count this failure and either retry silently or, if we've exhausted
        // retries / it's fatal, surface the full-screen error.
        matchmakingFailuresRef.current += 1;
        handleMatchmakingFailure(err);
      } finally {
        busyRef.current = false;
      }
    },
    [teardown, beginConnection, handleMatchmakingFailure],
  );

  useEffect(() => {
    startSearchingRef.current = startSearching;
  }, [startSearching]);

  // Connect directly to a specific match — used by PIN accept, which skips the
  // matchmaking queue entirely. Reuses the current camera stream + identity.
  const connectToMatch = useCallback(
    async (match: MatchResult) => {
      const rawStream = rawStreamRef.current;
      const identity = identityRef.current ?? getCachedIdentity();
      if (!rawStream || !identity) {
        toast("Camera isn't ready yet — open the app first.");
        return;
      }
      teardown();
      busyRef.current = true;
      try {
        identityRef.current = identity;
        attachPresence(identity);
        const outgoing = buildOutgoingStream(rawStream, cameraModeRef.current);
        outgoingRef.current = outgoing;
        setCtx({
          state: "matched",
          errorMessage: null,
          localStream: outgoing.stream,
          remoteStream: null,
          match,
          searchStartedAt: Date.now(),
          slowConnecting: false,
          cameraMode: cameraModeRef.current,
        });
        await beginConnection(match, outgoing.stream, identity);
      } catch (err) {
        if ((err as Error)?.message === "cancelled") return;
        console.error("[chat] pin connect error", err);
        recoverToSearch("That connection couldn't be completed.");
      } finally {
        busyRef.current = false;
      }
    },
    [teardown, beginConnection, recoverToSearch],
  );

  const next = useCallback(() => {
    if (busyRef.current) return;
    // teardown (inside startSearching) releases the current match on the server.
    void startSearching();
  }, [startSearching]);

  const end = useCallback(() => {
    teardown(); // releases the match + notifies the peer
    setCtx((c) => ({
      ...c,
      state: "ended",
      remoteStream: null,
      slowConnecting: false,
    }));
  }, [teardown]);

  const cancelSearch = useCallback(() => {
    teardown();
    setCtx((c) => ({
      ...c,
      state: "idle",
      match: null,
      slowConnecting: false,
      localStream: rawStreamRef.current,
    }));
  }, [teardown]);

  // Cancel a pending connection from the Matched/Connecting screen and slide
  // straight back into searching — never leaving an `already_in_match` behind.
  const cancelConnecting = useCallback(() => {
    recoverToSearch();
  }, [recoverToSearch]);

  /**
   * Change camera mode live during an active chat. Rebuilds the outgoing
   * stream and swaps the video track on the peer connection without
   * renegotiation. Also updates local preview.
   */
  const applyCameraMode = useCallback(async (mode: CameraMode) => {
    cameraModeRef.current = mode;
    setCtx((c) => ({ ...c, cameraMode: mode }));

    const raw = rawStreamRef.current;
    const rtc = rtcRef.current;
    if (!raw || !rtc) return;

    const prev = outgoingRef.current;
    const next = buildOutgoingStream(raw, mode);
    outgoingRef.current = next;

    try {
      await rtc.replaceVideoTrack(next.videoTrack);
    } catch (err) {
      console.error("[chat] replaceVideoTrack failed", err);
    }

    setCtx((c) => ({ ...c, localStream: next.stream }));

    // Dispose the previous processor AFTER the swap so frames never blank.
    prev?.cleanup();
  }, []);

  useEffect(() => {
    const onBeforeUnload = () => {
      teardown();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      teardown();
    };
  }, [teardown]);

  return {
    ctx,
    startSearching,
    connectToMatch,
    next,
    end,
    cancelSearch,
    cancelConnecting,
    applyCameraMode,
    // Escape hatches for premium actions (Mutual Reveal) that need to
    // piggy-back on the existing match signaling channel. Kept outside of
    // ChatContext so we don't have to re-render everything when they change.
    getSignaling: () => signalingRef.current,
    getSelfSessionId: () => identityRef.current?.sessionId ?? null,
  };
}
