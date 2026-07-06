// Real matchmaking backed by Supabase RPCs + Realtime broadcast.
// Public interface mirrors the old Matchmaker so useVideoChat is unchanged
// in shape.
import { supabase } from "@/integrations/supabase/client";
import type { GuestFilters } from "@/lib/guestSession";
import type { GuestIdentity } from "./guestRegistration";
import { toBackendFilters } from "./guestRegistration";
import type { RealtimeChannel } from "@supabase/supabase-js";

export interface MatchResult {
  matchId: string;
  peerId: string;
  isCaller: boolean;
  peerFilters: Partial<GuestFilters>;
  sharedInterests: string[];
}

interface MatchedPayload {
  match_id: string;
  peer_session_id: string;
  is_caller: boolean;
  peer_country?: string | null;
  peer_age_range?: string | null;
  peer_interests?: string[] | null;
}

const HEARTBEAT_MS = 8000;

function toResult(
  payload: MatchedPayload,
  selfFilters: GuestFilters,
): MatchResult {
  const peerInterests = payload.peer_interests ?? [];
  return {
    matchId: payload.match_id,
    peerId: payload.peer_session_id,
    isCaller: payload.is_caller,
    peerFilters: {
      country: payload.peer_country ?? undefined,
      ageRange: (payload.peer_age_range ?? undefined) as GuestFilters["ageRange"],
      interests: peerInterests,
    },
    sharedInterests: selfFilters.interests.filter((i) =>
      peerInterests.includes(i),
    ),
  };
}

export class SupabaseMatchmaker {
  private channel: RealtimeChannel | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private resolver: ((r: MatchResult) => void) | null = null;
  private rejecter: ((e: Error) => void) | null = null;
  private cancelled = false;
  private identity: GuestIdentity | null = null;

  async findMatch(
    identity: GuestIdentity,
    filters: GuestFilters,
  ): Promise<MatchResult> {
    this.identity = identity;
    this.cancelled = false;

    // Subscribe to our matchmaking channel BEFORE calling join_queue so we
    // don't miss a broadcast if a peer matches us immediately.
    const topic = `matchmaking:${identity.sessionId}`;
    this.channel = supabase.channel(topic);

    const matched = new Promise<MatchResult>((resolve, reject) => {
      this.resolver = resolve;
      this.rejecter = reject;
    });

    this.channel.on("broadcast", { event: "matched" }, ({ payload }) => {
      if (this.cancelled) return;
      const r = toResult(payload as MatchedPayload, filters);
      this.cleanup();
      this.resolver?.(r);
    });

    await new Promise<void>((resolve, reject) => {
      this.channel!.subscribe((status, err) => {
        if (status === "SUBSCRIBED") resolve();
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          reject(err ?? new Error(`Realtime ${status}`));
        }
      });
    });

    if (this.cancelled) throw new Error("cancelled");

    // Attempt to join / immediately pair.
    const { data, error } = await supabase.rpc("join_queue", {
      p_session_id: identity.sessionId,
      p_session_token: identity.sessionToken,
      p_preferences: toBackendFilters(filters),
    });
    if (error) {
      this.cleanup();
      throw new Error(error.message);
    }
    const result = data as
      | { matched: false }
      | (MatchedPayload & { matched: true });

    if (result.matched) {
      const r = toResult(result, filters);
      this.cleanup();
      return r;
    }

    // Enqueued — start heartbeat and wait for realtime broadcast.
    this.heartbeat = setInterval(() => {
      if (this.cancelled) return;
      void supabase.rpc("ping_queue", {
        p_session_id: identity.sessionId,
        p_session_token: identity.sessionToken,
      });
    }, HEARTBEAT_MS);

    return matched;
  }

  async cancel() {
    if (this.cancelled) return;
    this.cancelled = true;
    const id = this.identity;
    this.cleanup();
    this.rejecter?.(new Error("cancelled"));
    this.rejecter = null;
    this.resolver = null;
    if (id) {
      try {
        await supabase.rpc("leave_queue", {
          p_session_id: id.sessionId,
          p_session_token: id.sessionToken,
        });
      } catch {
        /* ignore */
      }
    }
  }

  private cleanup() {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
    if (this.channel) {
      supabase.removeChannel(this.channel);
      this.channel = null;
    }
  }
}
