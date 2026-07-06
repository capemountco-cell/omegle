// Signaling abstraction. Real deployments swap MockSignalingAdapter for a
// WebSocket/Supabase Realtime/Firebase adapter — the interface stays stable.
//
// The mock uses BroadcastChannel so two tabs on the same origin can act as
// two peers end-to-end. It's enough to validate the WebRTC + matchmaking
// wiring without a backend.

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
