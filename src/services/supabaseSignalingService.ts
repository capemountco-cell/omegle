// WebRTC signaling over a per-match Supabase Realtime broadcast channel.
// Same interface as the old mock — WebRTCSession is unchanged.
import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";

export type SignalMessage =
  // "ready" is a lightweight presence ping so the caller doesn't send the SDP
  // offer before the callee has finished subscribing to the broadcast channel.
  // Realtime broadcasts are NOT queued for late subscribers — without this,
  // the very first offer is silently dropped and the call never connects.
  | { type: "ready"; from: string; to: string }
  | { type: "offer"; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: "answer"; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: "ice"; from: string; to: string; candidate: RTCIceCandidateInit }
  | { type: "bye"; from: string; to: string }
  // Mutual Reveal protocol. `id` scopes accept/decline/ack to a single request
  // so a stale message from a previous request can't fire the current one.
  | { type: "reveal:request"; from: string; to: string; id: string }
  | { type: "reveal:ack"; from: string; to: string; id: string }
  | { type: "reveal:accept"; from: string; to: string; id: string }
  | { type: "reveal:decline"; from: string; to: string; id: string }
  | { type: "reveal:cancel"; from: string; to: string; id: string }
  // Lightweight emoji reaction broadcast to the peer.
  | { type: "reaction"; from: string; to: string; emoji: string };

export interface SignalingAdapter {
  connect(selfId: string): Promise<void>;
  send(msg: SignalMessage): void;
  onMessage(handler: (msg: SignalMessage) => void): () => void;
  disconnect(): void;
}

const SIGNAL_EVENT = "signal";

export class SupabaseSignalingAdapter implements SignalingAdapter {
  private channel: RealtimeChannel | null = null;
  private selfId = "";
  private handlers = new Set<(msg: SignalMessage) => void>();

  constructor(private matchId: string) {}

  async connect(selfId: string) {
    this.selfId = selfId;
    const topic = `signaling:${this.matchId}`;
    this.channel = supabase.channel(topic, {
      config: { broadcast: { self: false, ack: false } },
    });
    this.channel.on("broadcast", { event: SIGNAL_EVENT }, ({ payload }) => {
      const msg = payload as SignalMessage;
      if (!msg || msg.to !== this.selfId) return;
      this.handlers.forEach((h) => h(msg));
    });

    await new Promise<void>((resolve, reject) => {
      this.channel!.subscribe((status, err) => {
        if (status === "SUBSCRIBED") resolve();
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          reject(err ?? new Error(`Signaling ${status}`));
        }
      });
    });
  }

  send(msg: SignalMessage) {
    if (!this.channel) return;
    void this.channel.send({
      type: "broadcast",
      event: SIGNAL_EVENT,
      payload: msg,
    });
  }

  onMessage(handler: (msg: SignalMessage) => void) {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  disconnect() {
    this.handlers.clear();
    if (this.channel) {
      supabase.removeChannel(this.channel);
      this.channel = null;
    }
  }
}

export function createSignalingAdapter(matchId: string): SignalingAdapter {
  return new SupabaseSignalingAdapter(matchId);
}
