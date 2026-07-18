// Thin RTCPeerConnection wrapper. UI never touches RTCPeerConnection directly.
import type { SignalingAdapter, SignalMessage } from "./supabaseSignalingService";
import { AdaptiveBitrateController, type AdaptiveSample } from "./adaptiveBitrate";

const DEFAULT_ICE: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export interface WebRTCEvents {
  onRemoteStream: (stream: MediaStream) => void;
  onConnectionState: (state: RTCPeerConnectionState) => void;
  onQualityChange?: (info: {
    tier: string;
    bitrate: number;
    loss: number;
    rttMs: number;
  }) => void;
  /** Every ~1.5s while the call is up. Drives the in-call quality HUD. */
  onQualitySample?: (s: AdaptiveSample) => void;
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
  private abr: AdaptiveBitrateController | null = null;
  // Ready-handshake + offer-retry state. Realtime broadcasts have no backlog,
  // so we ping "ready" until the peer answers with its own ready, and the
  // caller re-sends the offer periodically until an answer arrives.
  private peerReady = false;
  private answered = false;
  private readyPingTimer: number | null = null;
  private offerRetryTimer: number | null = null;
  private lastOffer: RTCSessionDescriptionInit | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private hasRemoteDesc = false;

  constructor(private opts: WebRTCOptions) {
    this.pc = new RTCPeerConnection({
      iceServers: opts.iceServers ?? DEFAULT_ICE,
      bundlePolicy: "max-bundle",
    });

    // Local tracks
    opts.localStream.getTracks().forEach((track) => {
      const sender = this.pc.addTrack(track, opts.localStream);
      if (track.kind === "video") void this.tuneVideoSender(sender);
      if (track.kind === "audio") void this.tuneAudioSender(sender);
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
      const state = this.pc.connectionState;
      opts.events.onConnectionState(state);
      if (state === "connected") this.startAdaptive();
      else if (state === "failed" || state === "closed" || state === "disconnected") {
        this.abr?.stop();
      }
    };

    this.off = opts.signaling.onMessage((msg) => void this.handleSignal(msg));
  }

  async start() {
    // Both sides ping "ready" until they hear one back. Realtime broadcasts
    // are fire-and-forget with no backlog, so a bare offer sent right after
    // subscribe can arrive before the peer's subscription is active and be
    // lost forever — leaving one side seeing only their own camera.
    this.startReadyPings();
    if (!this.opts.isCaller) return;
    // Caller waits until peer confirms readiness before sending the offer.
    // If ready already arrived (fast peer), send immediately.
    if (this.peerReady) await this.sendOffer();
  }

  private startReadyPings() {
    const ping = () => {
      if (this.closed || this.peerReady) return;
      this.opts.signaling.send({
        type: "ready",
        from: this.opts.selfId,
        to: this.opts.peerId,
      });
    };
    ping();
    this.readyPingTimer = window.setInterval(ping, 400);
  }

  private stopReadyPings() {
    if (this.readyPingTimer !== null) {
      window.clearInterval(this.readyPingTimer);
      this.readyPingTimer = null;
    }
  }

  private async sendOffer() {
    if (this.closed || this.answered) return;
    if (!this.lastOffer) {
      const offer = await this.pc.createOffer();
      const tuned = this.preferHighQualityAudio(offer);
      await this.pc.setLocalDescription(tuned);
      this.lastOffer = this.pc.localDescription ?? tuned;
    }
    this.opts.signaling.send({
      type: "offer",
      from: this.opts.selfId,
      to: this.opts.peerId,
      sdp: this.lastOffer,
    });
    // Resend until an answer lands — covers the rare case where the peer
    // subscribed after our ping but still missed the first offer.
    if (this.offerRetryTimer === null) {
      this.offerRetryTimer = window.setInterval(() => {
        if (this.closed || this.answered) {
          this.stopOfferRetry();
          return;
        }
        if (this.lastOffer) {
          this.opts.signaling.send({
            type: "offer",
            from: this.opts.selfId,
            to: this.opts.peerId,
            sdp: this.lastOffer,
          });
        }
      }, 1200);
    }
  }

  private stopOfferRetry() {
    if (this.offerRetryTimer !== null) {
      window.clearInterval(this.offerRetryTimer);
      this.offerRetryTimer = null;
    }
  }

  /** Bump target bitrate + frame rate on the video sender for a sharper feed. */
  private async tuneVideoSender(sender: RTCRtpSender) {
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings.forEach((enc) => {
        enc.maxBitrate = 2_500_000; // ~2.5 Mbps for 720p30
        enc.maxFramerate = 30;
        // Prefer motion clarity over hard resolution downgrades.
        (enc as RTCRtpEncodingParameters).networkPriority = "high";
        (enc as RTCRtpEncodingParameters).priority = "high";
      });
      params.degradationPreference = "balanced";
      await sender.setParameters(params);
    } catch {
      /* older browsers — safe to ignore */
    }
  }

  /** Raise Opus bitrate for clearer voice. */
  private async tuneAudioSender(sender: RTCRtpSender) {
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings.forEach((enc) => {
        enc.maxBitrate = 128_000; // 128 kbps stereo Opus
        (enc as RTCRtpEncodingParameters).networkPriority = "high";
        (enc as RTCRtpEncodingParameters).priority = "high";
      });
      await sender.setParameters(params);
    } catch {
      /* ignore */
    }
  }

  /** Enable stereo + higher bitrate on Opus via SDP fmtp tweak. */
  private preferHighQualityAudio(
    desc: RTCSessionDescriptionInit,
  ): RTCSessionDescriptionInit {
    if (!desc.sdp) return desc;
    const lines = desc.sdp.split("\r\n");
    const opusPt = (() => {
      for (const l of lines) {
        const m = l.match(/^a=rtpmap:(\d+) opus\/48000/i);
        if (m) return m[1];
      }
      return null;
    })();
    if (!opusPt) return desc;
    const fmtpIdx = lines.findIndex((l) => l.startsWith(`a=fmtp:${opusPt} `));
    const extras =
      "stereo=1;sprop-stereo=1;maxaveragebitrate=128000;maxplaybackrate=48000;useinbandfec=1;usedtx=0";
    if (fmtpIdx >= 0) {
      lines[fmtpIdx] = `${lines[fmtpIdx]};${extras}`;
    } else {
      const rtpmapIdx = lines.findIndex((l) =>
        l.startsWith(`a=rtpmap:${opusPt} `),
      );
      if (rtpmapIdx >= 0) {
        lines.splice(rtpmapIdx + 1, 0, `a=fmtp:${opusPt} ${extras}`);
      }
    }
    return { type: desc.type, sdp: lines.join("\r\n") };
  }

  /**
   * Replace the outgoing video track without renegotiating. Used when the
   * user switches camera mode (e.g. Privacy Mode -> Reveal) mid-call.
   * Pass `null` to stop sending video.
   */
  async replaceVideoTrack(track: MediaStreamTrack | null) {
    if (this.closed) return;
    let sender = this.pc.getSenders().find((s) => s.track?.kind === "video");
    if (sender) {
      await sender.replaceTrack(track);
    } else if (track) {
      sender = this.pc.addTrack(track);
    }
    if (sender && track) await this.tuneVideoSender(sender);
  }

  /** Apply the same SDP + fmtp tweak on the callee side. */
  private preferHighQualityAnswer(desc: RTCSessionDescriptionInit) {
    return this.preferHighQualityAudio(desc);
  }

  /** Kick off adaptive-bitrate polling. Idempotent. */
  private startAdaptive() {
    if (this.abr || this.closed) return;
    this.abr = new AdaptiveBitrateController(this.pc, {
      onChange: (info) => {
        console.info(
          `[webrtc/abr] → ${info.tier} (${Math.round(info.bitrate / 1000)}kbps, loss=${(info.loss * 100).toFixed(1)}%, rtt=${Math.round(info.rttMs)}ms)`,
        );
        this.opts.events.onQualityChange?.(info);
      },
      onSample: (s) => {
        this.opts.events.onQualitySample?.(s);
      },
    });
    this.abr.start();
  }


  private async handleSignal(msg: SignalMessage) {
    if (this.closed || msg.from !== this.opts.peerId) return;
    try {
      if (msg.type === "ready") {
        // Peer is subscribed. Ack our own readiness (so their pings can
        // stop), then — if we're the caller — send the offer.
        if (!this.peerReady) {
          this.peerReady = true;
          // One-shot ack ensures the peer stops pinging even if their
          // subscription came up after our initial ping burst.
          this.opts.signaling.send({
            type: "ready",
            from: this.opts.selfId,
            to: this.opts.peerId,
          });
          this.stopReadyPings();
          if (this.opts.isCaller) await this.sendOffer();
        }
      } else if (msg.type === "offer") {
        await this.pc.setRemoteDescription(msg.sdp);
        this.hasRemoteDesc = true;
        // Flush any ICE that arrived before the offer.
        for (const cand of this.pendingIce.splice(0)) {
          try { await this.pc.addIceCandidate(cand); } catch { /* ignore */ }
        }
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(this.preferHighQualityAnswer(answer));
        this.opts.signaling.send({
          type: "answer",
          from: this.opts.selfId,
          to: this.opts.peerId,
          sdp: this.pc.localDescription ?? answer,
        });
      } else if (msg.type === "answer") {
        if (this.answered) return; // duplicate from offer-retry — ignore
        this.answered = true;
        this.stopOfferRetry();
        await this.pc.setRemoteDescription(msg.sdp);
        this.hasRemoteDesc = true;
        for (const cand of this.pendingIce.splice(0)) {
          try { await this.pc.addIceCandidate(cand); } catch { /* ignore */ }
        }
      } else if (msg.type === "ice") {
        // Queue candidates that arrive before the remote description is set.
        if (!this.hasRemoteDesc) {
          this.pendingIce.push(msg.candidate);
        } else {
          await this.pc.addIceCandidate(msg.candidate);
        }
      } else if (msg.type === "bye") {
        this.close();
      }
    } catch (err) {
      console.error("[webrtc] signal error", err);
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.stopReadyPings();
    this.stopOfferRetry();
    this.abr?.stop();
    this.abr = null;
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
