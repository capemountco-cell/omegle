// Signaling abstraction.
//
// ⚠️ Current implementation is a LOCAL MOCK. It uses BroadcastChannel, which
// only reaches other tabs on the same origin in the same browser. There is
// no global matching yet — two devices on the internet cannot find each
// other with this adapter.
//
// To go real: implement a new SignalingAdapter backed by a WebSocket / SSE /
// Supabase Realtime channel and swap it in via createSignalingAdapter().
// Everything above this layer (WebRTCSession, matchmaker, hook, UI) stays
// unchanged.



export type SignalMessage =
  | { type: "offer"; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: "answer"; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: "ice"; from: string; to: string; candidate: RTCIceCandidateInit }
  | { type: "bye"; from: string; to: string };

export interface SignalingAdapter {
  connect(selfId: string): Promise<void>;
  send(msg: SignalMessage): void;
  onMessage(handler: (msg: SignalMessage) => void): () => void;
  disconnect(): void;
}

export class MockSignalingAdapter implements SignalingAdapter {
  private channel: BroadcastChannel | null = null;
  private selfId = "";
  private handlers = new Set<(msg: SignalMessage) => void>();

  async connect(selfId: string) {
    this.selfId = selfId;
    if (typeof window === "undefined") return;
    this.channel = new BroadcastChannel("orbit.signaling.v1");
    this.channel.onmessage = (e: MessageEvent<SignalMessage>) => {
      const msg = e.data;
      if (!msg || msg.to !== this.selfId) return;
      this.handlers.forEach((h) => h(msg));
    };
  }

  send(msg: SignalMessage) {
    this.channel?.postMessage(msg);
  }

  onMessage(handler: (msg: SignalMessage) => void) {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  disconnect() {
    this.handlers.clear();
    this.channel?.close();
    this.channel = null;
  }
}

// Factory — switch to real adapter here later.
export function createSignalingAdapter(): SignalingAdapter {
  return new MockSignalingAdapter();
}
