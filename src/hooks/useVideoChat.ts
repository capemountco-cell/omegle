// State machine + orchestration for the whole chat lifecycle.
// Backed by Supabase RPCs + Realtime broadcast. UI stays presentational.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  cameraMode: CameraMode;
}

interface Args {
  localStream: MediaStream | null;
  filters: GuestFilters | null;
  cameraMode: CameraMode;
}

export function useVideoChat({ localStream, filters, cameraMode }: Args) {
  const [ctx, setCtx] = useState<ChatContext>({
    state: "idle",
    errorMessage: null,
    localStream: null,
    remoteStream: null,
    match: null,
    searchStartedAt: null,
    cameraMode,
  });

  const matcherRef = useRef<SupabaseMatchmaker | null>(null);
  const signalingRef = useRef<SignalingAdapter | null>(null);
  const rtcRef = useRef<WebRTCSession | null>(null);
  const identityRef = useRef<GuestIdentity | null>(null);
  const currentMatchRef = useRef<MatchResult | null>(null);
  const busyRef = useRef(false);
  const outgoingRef = useRef<OutgoingStreamHandle | null>(null);

  const filtersRef = useRef(filters);
  const rawStreamRef = useRef(localStream);
  const cameraModeRef = useRef(cameraMode);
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

  const teardownConnection = useCallback(() => {
    rtcRef.current?.close();
    rtcRef.current = null;
    signalingRef.current?.disconnect();
    signalingRef.current = null;
    disposeOutgoing();
  }, [disposeOutgoing]);

  const teardown = useCallback(() => {
    void matcherRef.current?.cancel();
    matcherRef.current = null;
    teardownConnection();
  }, [teardownConnection]);

  const beginConnection = useCallback(
    async (
      match: MatchResult,
      outgoing: MediaStream,
      identity: GuestIdentity,
    ) => {
      currentMatchRef.current = match;
      setCtx((c) => ({ ...c, state: "matched", match }));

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
              setCtx((c) => ({ ...c, state: "connected" }));
              void supabase.rpc("mark_connected", {
                p_session_id: identity.sessionId,
                p_session_token: identity.sessionToken,
                p_match_id: match.matchId,
              });
            } else if (s === "failed") {
              setCtx((c) => ({
                ...c,
                state: "error",
                errorMessage: "Connection failed.",
              }));
            } else if (s === "disconnected" || s === "closed") {
              setCtx((c) =>
                c.state === "connected" ? { ...c, state: "ended" } : c,
              );
            }
          },
        },
      });
      rtcRef.current = rtc;
      await rtc.start();
    },
    [],
  );

  const startSearching = useCallback(async (override?: GuestFilters) => {
    const currentFilters = override ?? filtersRef.current;
    if (override) filtersRef.current = override;
    const rawStream = rawStreamRef.current;
    if (!rawStream || !currentFilters) {
      setCtx((c) => ({
        ...c,
        state: "error",
        errorMessage: "Camera or filters not ready.",
      }));
      return;
    }
    // Always tear down any in-flight search/connection so callers (e.g. a
    // "Refresh search" tap) can restart cleanly without waiting on the
    // previous attempt.
    teardown();
    busyRef.current = true;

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
      setCtx((c) => ({
        ...c,
        state: "error",
        errorMessage:
          err instanceof Error ? err.message : "Something went wrong.",
      }));
    } finally {
      busyRef.current = false;
    }
  }, [teardown, beginConnection]);

  const endMatchOnServer = useCallback(async () => {
    const id = identityRef.current;
    const m = currentMatchRef.current;
    if (!id || !m) return;
    try {
      await supabase.rpc("end_match", {
        p_session_id: id.sessionId,
        p_session_token: id.sessionToken,
        p_match_id: m.matchId,
      });
    } catch {
      /* ignore */
    }
  }, []);

  const next = useCallback(() => {
    if (busyRef.current) return;
    void endMatchOnServer();
    void startSearching();
  }, [startSearching, endMatchOnServer]);

  const end = useCallback(() => {
    void endMatchOnServer();
    teardown();
    setCtx((c) => ({
      ...c,
      state: "ended",
      remoteStream: null,
    }));
  }, [teardown, endMatchOnServer]);

  const cancelSearch = useCallback(() => {
    teardown();
    setCtx((c) => ({
      ...c,
      state: "idle",
      match: null,
      localStream: rawStreamRef.current,
    }));
  }, [teardown]);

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
      void endMatchOnServer();
      teardown();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      teardown();
    };
  }, [teardown, endMatchOnServer]);

  return {
    ctx,
    startSearching,
    next,
    end,
    cancelSearch,
    applyCameraMode,
    // Escape hatches for premium actions (Mutual Reveal) that need to
    // piggy-back on the existing match signaling channel. Kept outside of
    // ChatContext so we don't have to re-render everything when they change.
    getSignaling: () => signalingRef.current,
    getSelfSessionId: () => identityRef.current?.sessionId ?? null,
  };
}
