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
import { assertInvariant } from "@/lib/invariants";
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
import type { AdaptiveSample } from "@/services/adaptiveBitrate";
import { attachPresence } from "@/services/presenceService";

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
  /** Latest network sample from the adaptive controller (in-call HUD). */
  quality: AdaptiveSample | null;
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
    quality: null,
  });

  const matcherRef = useRef<SupabaseMatchmaker | null>(null);
  const signalingRef = useRef<SignalingAdapter | null>(null);
  const rtcRef = useRef<WebRTCSession | null>(null);
  const identityRef = useRef<GuestIdentity | null>(null);
  const currentMatchRef = useRef<MatchResult | null>(null);
  const busyRef = useRef(false);
  const outgoingRef = useRef<OutgoingStreamHandle | null>(null);
  const connectTimersRef = useRef<{ slow?: number; fail?: number }>({});

  const filtersRef = useRef(filters);
  const rawStreamRef = useRef(localStream);
  const cameraModeRef = useRef(cameraMode);
  const stateRef = useRef<ChatState>(ctx.state);
  const startSearchingRef = useRef<((o?: GuestFilters) => Promise<void>) | null>(null);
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
    // Post-condition: connection refs must be clear so the next attempt
    // starts from a known-empty slate. A stale ref here is the classic
    // cause of "already_in_match" and stuck-connecting bugs.
    assertInvariant(
      rtcRef.current === null && signalingRef.current === null,
      "teardownConnection left stale refs",
    );
  }, [disposeOutgoing, clearConnectTimers]);

  const teardown = useCallback(() => {
    void matcherRef.current?.cancel();
    matcherRef.current = null;
    releaseMatch();
    teardownConnection();
    // Single source of truth: after teardown, no server-side match and no
    // matcher should be tracked locally.
    assertInvariant(
      matcherRef.current === null && currentMatchRef.current === null,
      "teardown left stale matcher/match refs",
    );
  }, [teardownConnection, releaseMatch]);

  // Auto-recover: silently tear down the failed attempt and slide back into a
  // fresh search. No error page, no manual retry.
  const recoverToSearch = useCallback((message?: string) => {
    if (message) toast(message);
    teardownConnection();
    void (async () => {
      const id = identityRef.current;
      if (id) {
        try {
          await supabase.rpc("release_stale_matches", {
            p_session_id: id.sessionId,
            p_session_token: id.sessionToken,
          });
        } catch {
          /* best-effort */
        }
      }
      void startSearchingRef.current?.();
    })();
  }, [teardownConnection]);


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

      const rtc = new WebRTCSession({
        selfId: identity.sessionId,
        peerId: match.peerId,
        isCaller: match.isCaller,
        localStream: outgoing,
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
              setCtx((c) => ({ ...c, state: "connected", slowConnecting: false }));
              void supabase.rpc("mark_connected", {
                p_session_id: identity.sessionId,
                p_session_token: identity.sessionToken,
                p_match_id: match.matchId,
              });
            } else if (s === "failed") {
              // Don't strand the user on an error page — recover automatically.
              recoverToSearch("Couldn't connect this time. Finding someone else…");
            } else if (s === "disconnected" || s === "closed") {
              setCtx((c) =>
                c.state === "connected" ? { ...c, state: "ended" } : c,
              );
            }
          },
          onQualitySample: (s) => {
            if (rtcRef.current !== rtc) return;
            setCtx((c) => ({ ...c, quality: s }));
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

  const releaseStaleServerState = useCallback(async () => {
    const id = identityRef.current;
    if (!id) return;
    try {
      await supabase.rpc("release_stale_matches", {
        p_session_id: id.sessionId,
        p_session_token: id.sessionToken,
      });
    } catch (err) {
      console.warn("[chat] release_stale_matches failed", err);
    }
  }, []);

  const startSearching = useCallback(
    async (override?: GuestFilters) => {
      const currentFilters = override ?? filtersRef.current;
      if (override) filtersRef.current = override;
      const rawStream = rawStreamRef.current;
      if (!rawStream || !currentFilters) {
        toast("Camera or filters aren't ready yet.");
        setCtx((c) => ({ ...c, state: "idle" }));
        return;
      }
      // Always tear down any in-flight search/connection so callers (a "Refresh
      // search" tap, an auto-recover, a cancel) restart cleanly. teardown()
      // releases the server match too, so no ghost sessions survive.
      teardown();
      busyRef.current = true;

      const attempt = async (retryOnStale: boolean): Promise<void> => {
        try {
          const identity = await registerGuest(currentFilters);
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
            quality: null,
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
          const raw = ((err as Error)?.message ?? "").toLowerCase();
          console.warn("[chat] start error", err);
          // Auto-heal a stale server-side match and retry once.
          if (retryOnStale && raw.includes("already_in_match")) {
            await releaseStaleServerState();
            teardownConnection();
            matcherRef.current = null;
            await attempt(false);
            return;
          }
          // Never dead-end. Toast + slide back to searching (or idle if we
          // don't have what we need to search again).
          toast("Couldn't connect. Finding someone else…");
          setCtx((c) => ({
            ...c,
            state: "searching",
            errorMessage: null,
            match: null,
            remoteStream: null,
            slowConnecting: false,
          }));
        }
      };

      try {
        await attempt(true);
      } finally {
        busyRef.current = false;
      }
    },
    [teardown, teardownConnection, beginConnection, releaseStaleServerState],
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
          quality: null,
        });
        await beginConnection(match, outgoing.stream, identity);
      } catch (err) {
        if ((err as Error)?.message === "cancelled") return;
        console.warn("[chat] pin connect error", err);
        await releaseStaleServerState();
        recoverToSearch("Couldn't connect. Finding someone else…");
      } finally {
        busyRef.current = false;
      }
    },
    [teardown, beginConnection, recoverToSearch, releaseStaleServerState],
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
