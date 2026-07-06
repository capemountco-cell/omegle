// State machine + orchestration for the whole chat lifecycle.
// Backed by Supabase RPCs + Realtime broadcast. UI stays presentational.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { GuestFilters } from "@/lib/guestSession";
import {
  incrementChatsStarted,
  pushInterestCombo,
} from "@/lib/guestSession";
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
}

interface Args {
  localStream: MediaStream | null;
  filters: GuestFilters | null;
}

export function useVideoChat({ localStream, filters }: Args) {
  const [ctx, setCtx] = useState<ChatContext>({
    state: "idle",
    errorMessage: null,
    localStream: null,
    remoteStream: null,
    match: null,
    searchStartedAt: null,
  });

  const matcherRef = useRef<SupabaseMatchmaker | null>(null);
  const signalingRef = useRef<SignalingAdapter | null>(null);
  const rtcRef = useRef<WebRTCSession | null>(null);
  const identityRef = useRef<GuestIdentity | null>(null);
  const currentMatchRef = useRef<MatchResult | null>(null);
  const busyRef = useRef(false);

  const filtersRef = useRef(filters);
  const streamRef = useRef(localStream);
  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);
  useEffect(() => {
    streamRef.current = localStream;
    setCtx((c) => ({ ...c, localStream }));
  }, [localStream]);

  // Reuse cached identity from prior visit — the actual filter sync happens
  // on first startSearching (register_guest is upsert).
  useMemo(() => {
    identityRef.current = getCachedIdentity();
    if (identityRef.current) attachPresence(identityRef.current);
    return null;
  }, []);

  const teardownConnection = useCallback(() => {
    rtcRef.current?.close();
    rtcRef.current = null;
    signalingRef.current?.disconnect();
    signalingRef.current = null;
  }, []);

  const teardown = useCallback(() => {
    void matcherRef.current?.cancel();
    matcherRef.current = null;
    teardownConnection();
  }, [teardownConnection]);

  const beginConnection = useCallback(
    async (match: MatchResult, stream: MediaStream, identity: GuestIdentity) => {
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
        localStream: stream,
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

  const startSearching = useCallback(async () => {
    const currentFilters = filtersRef.current;
    const currentStream = streamRef.current;
    if (!currentStream || !currentFilters) {
      setCtx((c) => ({
        ...c,
        state: "error",
        errorMessage: "Camera or filters not ready.",
      }));
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;

    try {
      teardown();

      // Always re-register so the backend has our latest filters.
      const identity = await registerGuest(currentFilters);
      identityRef.current = identity;
      attachPresence(identity);

      setCtx({
        state: "searching",
        errorMessage: null,
        localStream: currentStream,
        remoteStream: null,
        match: null,
        searchStartedAt: Date.now(),
      });

      incrementChatsStarted();
      pushInterestCombo(currentFilters.interests);

      const matcher = new SupabaseMatchmaker();
      matcherRef.current = matcher;
      const match = await matcher.findMatch(identity, currentFilters);
      if (matcherRef.current !== matcher) return; // cancelled

      await beginConnection(match, currentStream, identity);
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
    setCtx((c) => ({ ...c, state: "idle", match: null }));
  }, [teardown]);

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

  return { ctx, startSearching, next, end, cancelSearch };
}
