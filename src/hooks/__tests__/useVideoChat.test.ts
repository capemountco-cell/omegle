/**
 * Integration tests for the connection state machine in useVideoChat.
 *
 * We mock the collaborator modules (Supabase client, WebRTCSession, matchmaker,
 * signaling, presence, camera composition, guest registration) so the hook's
 * lifecycle can be driven deterministically.
 *
 * Coverage:
 *  1. Happy path:            search → matched → connected
 *  2. Connection timeout:    watchdog fires → auto-recover to searching
 *  3. "Try again" cleanup:   startSearching from ended state releases refs
 *  4. PIN direct-join fail:  connectToMatch throws → recovers to searching
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---- Module mocks (must be declared before importing the hook) ------------

const rpcSpy = vi.fn(async (..._args: unknown[]) => ({ data: null, error: null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (...args: unknown[]) => rpcSpy(...args) },
}));

let matcherFindMatch: (...args: unknown[]) => Promise<unknown> = vi.fn();
let matcherCancel: () => Promise<void> = vi.fn(async () => {});
vi.mock("@/services/supabaseMatchmakingService", () => ({
  SupabaseMatchmaker: class {
    findMatch = (...a: unknown[]) => matcherFindMatch(...a);
    cancel = () => matcherCancel();
  },
}));

let matcherFindMatch = vi.fn();
let matcherCancel = vi.fn(async () => {});
vi.mock("@/services/supabaseMatchmakingService", () => ({
  SupabaseMatchmaker: class {
    findMatch = (...a: unknown[]) => matcherFindMatch(...a);
    cancel = () => matcherCancel();
  },
}));

const signalingConnect = vi.fn(async () => {});
const signalingDisconnect = vi.fn();
vi.mock("@/services/supabaseSignalingService", () => ({
  createSignalingAdapter: () => ({
    connect: signalingConnect,
    disconnect: signalingDisconnect,
    send: () => {},
    onMessage: () => () => {},
  }),
}));

type RtcEvents = {
  onRemoteStream: (s: MediaStream) => void;
  onConnectionState: (s: RTCPeerConnectionState) => void;
};
let lastRtc: {
  events: RtcEvents;
  close: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
} | null = null;
vi.mock("@/services/webRTCService", () => ({
  WebRTCSession: class {
    events: RtcEvents;
    close = vi.fn();
    start = vi.fn(async () => {});
    replaceVideoTrack = vi.fn(async () => {});
    constructor(opts: { events: RtcEvents }) {
      this.events = opts.events;
      lastRtc = this;
    }
  },
}));

vi.mock("@/services/presenceService", () => ({
  attachPresence: vi.fn(),
}));

vi.mock("@/services/cameraModeService", () => ({
  buildOutgoingStream: (raw: MediaStream) => ({
    stream: raw,
    videoTrack: raw.getVideoTracks?.()[0] ?? null,
    cleanup: vi.fn(),
  }),
}));

const identity = {
  anonymousId: "anon-1",
  sessionId: "sess-1",
  sessionToken: "tok-1",
};
vi.mock("@/services/guestRegistration", () => ({
  registerGuest: vi.fn(async () => identity),
  getCachedIdentity: () => identity,
  toBackendFilters: (f: unknown) => f,
}));

vi.mock("@/lib/guestSession", async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    "@/lib/guestSession",
  );
  return {
    ...actual,
    incrementChatsStarted: vi.fn(),
    pushInterestCombo: vi.fn(),
  };
});

// ---- Imports under test ---------------------------------------------------
import { useVideoChat } from "@/hooks/useVideoChat";
import type { GuestFilters } from "@/lib/guestSession";

const filters: GuestFilters = {
  gender: "male",
  matchWith: "everyone",
  ageRange: "18-24",
  country: "all",
  interests: [],
  ageConfirmed: true,
};

function makeStream(): MediaStream {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const track = new (globalThis as any).MediaStreamTrack("video");
  return new MediaStream([track]);
}

const matchPayload = {
  matchId: "match-1",
  peerId: "peer-1",
  isCaller: true,
  peerFilters: {},
  sharedInterests: [],
};

beforeEach(() => {
  vi.useFakeTimers();
  rpcSpy.mockReset().mockResolvedValue({ data: null, error: null });
  matcherFindMatch = vi.fn().mockResolvedValue(matchPayload);
  matcherCancel = vi.fn(async () => {});
  signalingConnect.mockClear();
  signalingDisconnect.mockClear();
  lastRtc = null;
});
afterEach(() => {
  vi.useRealTimers();
});

async function flush() {
  // Let awaited promises inside the hook settle between fake-timer ticks.
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("useVideoChat state machine", () => {
  it("searches → matches → connects on happy path", async () => {
    const stream = makeStream();
    const { result } = renderHook(() =>
      useVideoChat({ localStream: stream, filters, cameraMode: "open" }),
    );
    expect(result.current.ctx.state).toBe("idle");

    await act(async () => {
      await result.current.startSearching();
    });
    await flush();

    // findMatch resolved → beginConnection → connecting
    expect(result.current.ctx.match?.matchId).toBe("match-1");
    await waitFor(() =>
      expect(["connecting", "matched"]).toContain(result.current.ctx.state),
    );

    // Simulate WebRTC signalling: peer becomes connected.
    expect(lastRtc).not.toBeNull();
    act(() => {
      lastRtc!.events.onConnectionState("connected");
    });
    expect(result.current.ctx.state).toBe("connected");

    // mark_connected RPC fired.
    expect(rpcSpy).toHaveBeenCalledWith(
      "mark_connected",
      expect.objectContaining({ p_match_id: "match-1" }),
    );
  });

  it("recovers to searching when the connection watchdog fails", async () => {
    const stream = makeStream();
    // Second startSearching (the auto-recover) should also produce a match so
    // we can observe the recovery loop landing on searching then connecting.
    const { result } = renderHook(() =>
      useVideoChat({ localStream: stream, filters, cameraMode: "open" }),
    );

    await act(async () => {
      await result.current.startSearching();
    });
    await flush();
    expect(lastRtc).not.toBeNull();
    const firstRtc = lastRtc;

    // Advance past the FAIL watchdog (20s) without ever going connected.
    await act(async () => {
      vi.advanceTimersByTime(21_000);
    });
    await flush();

    // The failed session's rtc was closed AND we're back searching/matched.
    expect(firstRtc!.close).toHaveBeenCalled();
    expect(["searching", "matched", "connecting", "connected"]).toContain(
      result.current.ctx.state,
    );
    // Never dead-ended.
    expect(result.current.ctx.state).not.toBe("error");
  });

  it("cleans up and restarts on Try Again after end()", async () => {
    const stream = makeStream();
    const { result } = renderHook(() =>
      useVideoChat({ localStream: stream, filters, cameraMode: "open" }),
    );

    await act(async () => {
      await result.current.startSearching();
    });
    await flush();
    act(() => lastRtc!.events.onConnectionState("connected"));
    expect(result.current.ctx.state).toBe("connected");

    const firstRtc = lastRtc;
    act(() => result.current.end());
    expect(result.current.ctx.state).toBe("ended");
    expect(firstRtc!.close).toHaveBeenCalled();
    // end_match RPC was sent to release the server-side match.
    expect(rpcSpy).toHaveBeenCalledWith(
      "end_match",
      expect.objectContaining({ p_match_id: "match-1" }),
    );

    // Try Again: fresh search.
    lastRtc = null;
    await act(async () => {
      await result.current.startSearching();
    });
    await flush();
    expect(lastRtc).not.toBeNull();
    expect(lastRtc).not.toBe(firstRtc);
    expect(result.current.ctx.match?.matchId).toBe("match-1");
  });

  it("recovers from PIN direct-join failure without dead-ending", async () => {
    const stream = makeStream();
    const { result } = renderHook(() =>
      useVideoChat({ localStream: stream, filters, cameraMode: "open" }),
    );

    // First call to beginConnection (via connectToMatch) throws by making
    // signaling.connect reject just for this attempt.
    signalingConnect.mockRejectedValueOnce(new Error("signaling exploded"));

    await act(async () => {
      await result.current.connectToMatch(matchPayload);
    });
    await flush();
    // recoverToSearch → startSearching → succeed with the default findMatch.
    await waitFor(() =>
      expect(["searching", "matched", "connecting", "connected"]).toContain(
        result.current.ctx.state,
      ),
    );
    expect(result.current.ctx.state).not.toBe("error");
    // release_stale_matches was invoked to clear ghost server-side state.
    expect(rpcSpy).toHaveBeenCalledWith(
      "release_stale_matches",
      expect.any(Object),
    );
  });
});
