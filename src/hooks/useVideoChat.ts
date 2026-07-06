// State machine + orchestration for the whole chat lifecycle.
// UI components stay presentational; all matchmaking / WebRTC lives here.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GuestFilters } from "@/lib/guestSession";
import {
  getGuestId,
  incrementChatsStarted,
  pushInterestCombo,
} from "@/lib/guestSession";

import { Matchmaker, type MatchResult } from "@/services/matchmakingService";
import {
  createSignalingAdapter,
  type SignalingAdapter,
} from "@/services/signalingService";
import { WebRTCSession } from "@/services/webRTCService";
import { createSession, type ChatSession } from "@/services/sessionService";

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
  session: ChatSession | null;
  match: MatchResult | null;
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
    session: null,
    match: null,
  });

  const matcherRef = useRef<Matchmaker | null>(null);
  const signalingRef = useRef<SignalingAdapter | null>(null);
  const rtcRef = useRef<WebRTCSession | null>(null);
  const busyRef = useRef(false);
  const guestId = useMemo(() => getGuestId(), []);

  // Latest-value refs so callbacks don't capture stale filters/stream.
  const filtersRef = useRef(filters);
  const streamRef = useRef(localStream);
  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);
  useEffect(() => {
    streamRef.current = localStream;
    setCtx((c) => ({ ...c, localStream }));
  }, [localStream]);

  const teardown = useCallback(() => {
    matcherRef.current?.cancel();
    matcherRef.current = null;
    rtcRef.current?.close();
    rtcRef.current = null;
    signalingRef.current?.disconnect();
    signalingRef.current = null;
  }, []);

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
      const session = createSession();

      setCtx({
        state: "searching",
        errorMessage: null,
        localStream: currentStream,
        remoteStream: null,
        session,
        match: null,
      });

      // Session memory: count started chats + remember interest combo.
      incrementChatsStarted();
      pushInterestCombo(currentFilters.interests);

      const matcher = new Matchmaker();
      matcherRef.current = matcher;
      const match = await matcher.findMatch({
        guestId,
        filters: currentFilters,
        enqueuedAt: Date.now(),
      });

      if (matcherRef.current !== matcher) return; // cancelled

      setCtx((c) => ({
        ...c,
        state: "matched",
        match,
        session: { ...session, peerId: match.peerId },
      }));

      const signaling = createSignalingAdapter();
      signalingRef.current = signaling;
      await signaling.connect(guestId);

      setCtx((c) => ({ ...c, state: "connecting" }));

      const rtc = new WebRTCSession({
        selfId: guestId,
        peerId: match.peerId,
        isCaller: match.isCaller,
        localStream: currentStream,
        signaling,
        events: {
          onRemoteStream: (stream) => {
            if (rtcRef.current !== rtc) return;
            setCtx((c) => ({ ...c, remoteStream: stream }));
          },
          onConnectionState: (s) => {
            if (rtcRef.current !== rtc) return; // late event after teardown
            if (s === "connected") {
              setCtx((c) => ({ ...c, state: "connected" }));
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
    } catch (err) {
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
  }, [guestId, teardown]);

  const next = useCallback(() => {
    if (busyRef.current) return;
    void startSearching();
  }, [startSearching]);

  const end = useCallback(() => {
    teardown();
    // Preserve `match` so the post-chat recap can show peer details.
    setCtx((c) => ({
      ...c,
      state: "ended",
      remoteStream: null,
    }));
  }, [teardown]);


  const cancelSearch = useCallback(() => {
    teardown();
    setCtx((c) => ({ ...c, state: "idle", match: null }));
  }, [teardown]);

  // Free peer connection on full page unload/refresh. We intentionally do
  // NOT tear down on visibilitychange — mobile backgrounding is a normal
  // pause and WebRTC survives it.
  useEffect(() => {
    const onBeforeUnload = () => teardown();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      teardown();
    };
  }, [teardown]);

  return { ctx, startSearching, next, end, cancelSearch };
}

