// Thin RTCPeerConnection wrapper. UI never touches RTCPeerConnection directly.
import type { SignalingAdapter, SignalMessage } from "./supabaseSignalingService";

const DEFAULT_ICE: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export interface WebRTCEvents {
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionState: (state: RTCPeerConnectionState) => void;
}

export interface WebRTCOptions {
  selfId: string;
  peerId: string;
  isCaller: boolean;
  localStream: MediaStream;
  signaling: SignalingAdapter;
  events: WebRTCEvents;
  iceServers?: RTCIceServer[];
}

export class WebRTCSession {
  private pc: RTCPeerConnection;
  private off: () => void;
  private closed = false;

  constructor(private opts: WebRTCOptions) {
    this.pc = new RTCPeerConnection({
      iceServers: opts.iceServers ?? DEFAULT_ICE,
    });

    // Local tracks
    opts.localStream.getTracks().forEach((track) => {
      this.pc.addTrack(track, opts.localStream);
    });

    // Remote stream aggregation
    const remote = new MediaStream();
    this.pc.ontrack = (e) => {
      e.streams[0]?.getTracks().forEach((t) => remote.addTrack(t));
      opts.events.onRemoteStream(remote);
    };

    this.pc.onicecandidate = (e) => {
      if (e.candidate) {
        opts.signaling.send({
          type: "ice",
          from: opts.selfId,
          to: opts.peerId,
          candidate: e.candidate.toJSON(),
        });
      }
    };

    this.pc.onconnectionstatechange = () => {
      opts.events.onConnectionState(this.pc.connectionState);
    };

    this.off = opts.signaling.onMessage((msg) => void this.handleSignal(msg));
  }

  async start() {
    if (!this.opts.isCaller) return;
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    this.opts.signaling.send({
      type: "offer",
      from: this.opts.selfId,
      to: this.opts.peerId,
      sdp: offer,
    });
  }

  /**
   * Replace the outgoing video track without renegotiating. Used when the
   * user switches camera mode (e.g. Privacy Mode -> Reveal) mid-call.
   * Pass `null` to stop sending video.
   */
  async replaceVideoTrack(track: MediaStreamTrack | null) {
    if (this.closed) return;
    const sender = this.pc
      .getSenders()
      .find((s) => s.track?.kind === "video");
    if (sender) {
      await sender.replaceTrack(track);
    } else if (track) {
      this.pc.addTrack(track);
    }
  }

  private async handleSignal(msg: SignalMessage) {
    if (this.closed || msg.from !== this.opts.peerId) return;
    try {
      if (msg.type === "offer") {
        await this.pc.setRemoteDescription(msg.sdp);
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);
        this.opts.signaling.send({
          type: "answer",
          from: this.opts.selfId,
          to: this.opts.peerId,
          sdp: answer,
        });
      } else if (msg.type === "answer") {
        await this.pc.setRemoteDescription(msg.sdp);
      } else if (msg.type === "ice") {
        await this.pc.addIceCandidate(msg.candidate);
      } else if (msg.type === "bye") {
        // The peer left explicitly. RTCPeerConnection.close() fires no events,
        // so surface the transition ourselves — otherwise the UI would wait out
        // the connect watchdog before recovering. The state machine decides
        // whether this is a normal hang-up (connected) or a mid-handshake
        // vanish (recover into searching).
        if (!this.closed) this.opts.events.onConnectionState("closed");
        this.close();
      }
    } catch (err) {
      console.error("[webrtc] signal error", err);
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.opts.signaling.send({
        type: "bye",
        from: this.opts.selfId,
        to: this.opts.peerId,
      });
    } catch {
      /* ignore */
    }
    this.off();
    // Note: we do NOT stop local tracks here. The MediaStream is owned by
    // the caller (the hook/page) and reused across sessions. Closing the
    // peer connection is enough to end sending.
    try {
      this.pc.close();
    } catch {
      /* ignore */
    }
  }
}
