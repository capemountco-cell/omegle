// Session-PIN direct-join service.
//
// Responsibilities:
//   1. Guarantee the current guest session has a stable 6-digit PIN.
//   2. Subscribe to inbound PIN join requests on `pin_requests:{sessionId}`.
//   3. Send outbound "request-to-join" calls and track their lifecycle
//      (accepted / declined / expired / cancelled).
//
// This module owns ALL PIN business logic; UI components stay presentational.
// PIN accepts flow through the existing matchmaking channel — the server
// broadcasts `matched` events on `matchmaking:{sessionId}` for both users,
// which `SupabaseMatchmaker` already resolves. So there is no protocol
// change for the WebRTC / signaling stack.
import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { GuestIdentity } from "./guestRegistration";
import type { MatchResult } from "./supabaseMatchmakingService";

export interface IncomingPinRequest {
  requestId: string;
  requesterSessionId: string;
  requesterCountry?: string | null;
  requesterAgeRange?: string | null;
  requesterInterests: string[];
  expiresAt: number;
}

export interface OutboundPinRequest {
  requestId: string;
  pin: string;
  expiresAt: number;
}

export type PinResponseStatus = "accepted" | "declined" | "expired" | "cancelled";

interface Listener {
  onIncoming?: (req: IncomingPinRequest) => void;
  onRequestExpired?: (requestId: string) => void;
  /**
   * Fired when one of OUR outbound requests resolves. On "accepted" the
   * `match` is populated so a requester who isn't running the matchmaking
   * listener can connect directly.
   */
  onResponse?: (
    requestId: string,
    status: PinResponseStatus,
    match?: MatchResult | null,
  ) => void;
}

/** Formats a raw PIN into "483 921" for display. */
export function formatPin(pin: string): string {
  const clean = pin.replace(/\D/g, "").slice(0, 6);
  if (clean.length !== 6) return clean;
  return `${clean.slice(0, 3)} ${clean.slice(3)}`;
}

export class PinService {
  private channel: RealtimeChannel | null = null;
  private listeners = new Set<Listener>();
  private identity: GuestIdentity | null = null;
  private pin: string | null = null;

  /** Attach to a session; ensures a PIN exists and starts listening. */
  async attach(identity: GuestIdentity): Promise<string> {
    if (this.identity?.sessionId === identity.sessionId && this.pin) return this.pin;
    // Only reset the realtime channel — NOT the subscriber set. Long-lived
    // consumers (the PinProvider) register listeners independently of which
    // session is attached and must survive an (in practice rare) re-attach.
    if (this.channel) {
      supabase.removeChannel(this.channel);
      this.channel = null;
    }
    this.identity = identity;

    const { data, error } = await supabase.rpc("ensure_session_pin", {
      p_session_id: identity.sessionId,
      p_session_token: identity.sessionToken,
    });
    if (error) throw new Error(error.message);
    this.pin = data as string;

    const topic = `pin_requests:${identity.sessionId}`;
    this.channel = supabase.channel(topic);
    this.channel.on("broadcast", { event: "pin_request" }, ({ payload }) => {
      const p = payload as {
        request_id: string;
        requester_session_id: string;
        requester_country?: string | null;
        requester_age_range?: string | null;
        requester_interests?: string[] | null;
        expires_at: string;
      };
      const req: IncomingPinRequest = {
        requestId: p.request_id,
        requesterSessionId: p.requester_session_id,
        requesterCountry: p.requester_country ?? null,
        requesterAgeRange: p.requester_age_range ?? null,
        requesterInterests: p.requester_interests ?? [],
        expiresAt: Date.parse(p.expires_at) || Date.now() + 30_000,
      };
      this.listeners.forEach((l) => l.onIncoming?.(req));
    });
    this.channel.on("broadcast", { event: "pin_response" }, ({ payload }) => {
      const p = payload as {
        request_id: string;
        status: PinResponseStatus;
        match_id?: string;
        peer_session_id?: string;
        is_caller?: boolean;
        peer_country?: string | null;
        peer_age_range?: string | null;
        peer_interests?: string[] | null;
      };
      let match: MatchResult | null = null;
      if (p.status === "accepted" && p.match_id && p.peer_session_id) {
        match = {
          matchId: p.match_id,
          peerId: p.peer_session_id,
          isCaller: p.is_caller ?? true,
          peerFilters: {
            country: p.peer_country ?? undefined,
            ageRange: (p.peer_age_range ?? undefined) as never,
            interests: p.peer_interests ?? [],
          },
          sharedInterests: [],
        };
      }
      this.listeners.forEach((l) => l.onResponse?.(p.request_id, p.status, match));
    });
    await new Promise<void>((resolve, reject) => {
      this.channel!.subscribe((status, err) => {
        if (status === "SUBSCRIBED") resolve();
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          reject(err ?? new Error(`PIN channel ${status}`));
        }
      });
    });
    return this.pin;
  }

  getPin(): string | null {
    return this.pin;
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  }

  /** Send a join request to the owner of `pin`. Server rate-limits attempts. */
  async requestJoin(pin: string): Promise<OutboundPinRequest> {
    if (!this.identity) throw new Error("no_session");
    const clean = pin.replace(/\D/g, "");
    if (clean.length !== 6) throw new Error("invalid_pin_format");
    const { data, error } = await supabase.rpc("request_join_by_pin", {
      p_session_id: this.identity.sessionId,
      p_session_token: this.identity.sessionToken,
      p_pin: clean,
    });
    if (error) throw new Error(mapPinError(error.message));
    const p = data as { request_id: string; expires_at: string };
    return {
      requestId: p.request_id,
      pin: clean,
      expiresAt: Date.parse(p.expires_at) || Date.now() + 30_000,
    };
  }

  async respond(
    requestId: string,
    accept: boolean,
  ): Promise<{ status: string; matchId: string | null }> {
    if (!this.identity) throw new Error("no_session");
    const { data, error } = await supabase.rpc("respond_join_request", {
      p_session_id: this.identity.sessionId,
      p_session_token: this.identity.sessionToken,
      p_request_id: requestId,
      p_accept: accept,
    });
    if (error) throw new Error(mapPinError(error.message));
    const p = (data ?? {}) as { status?: string; match_id?: string };
    return { status: p.status ?? (accept ? "accepted" : "declined"), matchId: p.match_id ?? null };
  }

  async cancelOutbound(requestId: string): Promise<void> {
    if (!this.identity) return;
    try {
      await supabase.rpc("cancel_join_request", {
        p_session_id: this.identity.sessionId,
        p_session_token: this.identity.sessionToken,
        p_request_id: requestId,
      });
    } catch {
      /* ignore */
    }
  }

  detach() {
    if (this.channel) {
      supabase.removeChannel(this.channel);
      this.channel = null;
    }
    this.listeners.clear();
    this.identity = null;
    this.pin = null;
  }
}

function mapPinError(raw: string): string {
  const msg = raw.toLowerCase();
  if (msg.includes("invalid_pin_format")) return "Enter a 6-digit PIN.";
  if (msg.includes("rate_limited")) return "Too many attempts. Try again in a few minutes.";
  if (msg.includes("too_many_pending")) return "You already have 3 pending requests.";
  if (msg.includes("cannot_join_self")) return "That's your own PIN.";
  if (msg.includes("pin_not_found") || msg.includes("target_offline") || msg.includes("target_unavailable")) {
    return "No one available with that PIN right now.";
  }
  if (msg.includes("duplicate_request")) return "You've already sent them a request.";
  if (msg.includes("request_expired")) return "That request expired.";
  if (msg.includes("no_longer_available")) return "They're no longer available.";
  return "Something went wrong. Try again.";
}

// Module-level singleton so React hooks + services share one PIN channel.
let singleton: PinService | null = null;
export function getPinService(): PinService {
  if (!singleton) singleton = new PinService();
  return singleton;
}
