// Thin RTCPeerConnection wrapper. UI never touches RTCPeerConnection directly.
import type { SignalingAdapter, SignalMessage } from "./supabaseSignalingService";

const DEFAULT_ICE: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

// Ceilings for the outgoing media. High enough for a crisp 720p face-to-face
// call, capped so a weak uplink degrades gracefully (softer picture) instead of
// collapsing into frozen/garbled frames from packet loss.
const MAX_VIDEO_BITRATE = 2_500_000;
const MAX_VIDEO_FRAMERATE = 30;
// WebRTC's default Opus encoding is ~32 kbps mono, which sounds thin. Lift the
// ceiling to full-band stereo-quality voice.
const MAX_AUDIO_BITRATE = 64_000;

/**
 * Raise Opus quality in the SDP: higher average bitrate, stereo, and DTX off so
 * voice stays full and continuous. Works across Chrome/Firefox/Safari (unlike
 * setParameters, which several browsers ignore for audio).
 */
function boostOpus(sdp: string): string {
  const rtpmap = sdp.match(/a=rtpmap:(\d+) opus\/48000\/2/i);
  if (!rtpmap) return sdp;
  const pt = rtpmap[1];
  const extra = `stereo=1;sprop-stereo=1;maxaveragebitrate=${MAX_AUDIO_BITRATE};maxplaybackrate=48000;useinbandfec=1;usedtx=0`;
  const fmtpRe = new RegExp(`a=fmtp:${pt} (.*)`);
  if (fmtpRe.test(sdp)) {
    return sdp.replace(fmtpRe, (_m, params) => `a=fmtp:${pt} ${params};${extra}`);
  }
  // No fmtp line — add one right after the rtpmap line.
  return sdp.replace(rtpmap[0], `${rtpmap[0]}\r\na=fmtp:${pt} ${extra}`);
}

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
      // Pre-gather a few candidates so setup is snappier, and mux everything
      // onto one transport (fewer ports to punch, more reliable connects).
      iceCandidatePoolSize: 4,
      bundlePolicy: "max-bundle",
      rtcpMuxPolicy: "require",
    });

    // Local tracks
    opts.localStream.getTracks().forEach((track) => {
      // Hint the encoder: faces in a video chat are "motion", not "detail".
      if (track.kind === "video") track.contentHint = "motion";
      this.pc.addTrack(track, opts.localStream);
    });
    void this.tuneVideoSender();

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
      // Re-apply encoding caps once connected — some browsers reset encodings
      // after negotiation, and the sender only exists reliably by now.
      if (this.pc.connectionState === "connected") void this.tuneVideoSender();
      opts.events.onConnectionState(this.pc.connectionState);
    };

    this.off = opts.signaling.onMessage((msg) => void this.handleSignal(msg));
  }

  /**
   * Constrain the outgoing encodings: lift the audio bitrate for clear voice,
   * cap video bitrate + framerate, and prefer a balanced quality/framerate
   * trade-off under congestion. Without this the encoder starts conservative
   * and, on a low-res source, never delivers a crisp picture.
   * Best-effort — some browsers reject setParameters before negotiation.
   */
  private async tuneVideoSender() {
    for (const sender of this.pc.getSenders()) {
      const kind = sender.track?.kind;
      if (kind !== "video" && kind !== "audio") continue;
      try {
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        if (kind === "video") {
          params.encodings[0].maxBitrate = MAX_VIDEO_BITRATE;
          params.encodings[0].maxFramerate = MAX_VIDEO_FRAMERATE;
          // Keep resolution + framerate balanced when bandwidth drops, rather
          // than freezing (maintain-resolution) or slideshow (maintain-framerate).
          params.degradationPreference = "balanced";
        } else {
          params.encodings[0].maxBitrate = MAX_AUDIO_BITRATE;
        }
        await sender.setParameters(params);
      } catch {
        /* not all browsers allow this pre-negotiation; re-tuned on connect */
      }
    }
  }

  async start() {
    if (!this.opts.isCaller) return;
    const offer = await this.pc.createOffer();
    const sdp = { type: offer.type, sdp: boostOpus(offer.sdp ?? "") };
    await this.pc.setLocalDescription(sdp);
    this.opts.signaling.send({
      type: "offer",
      from: this.opts.selfId,
      to: this.opts.peerId,
      sdp,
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
    if (track) track.contentHint = "motion";
    if (sender) {
      await sender.replaceTrack(track);
    } else if (track) {
      this.pc.addTrack(track);
    }
    await this.tuneVideoSender();
  }

  private async handleSignal(msg: SignalMessage) {
    if (this.closed || msg.from !== this.opts.peerId) return;
    try {
      if (msg.type === "offer") {
        await this.pc.setRemoteDescription(msg.sdp);
        const answer = await this.pc.createAnswer();
        const sdp = { type: answer.type, sdp: boostOpus(answer.sdp ?? "") };
        await this.pc.setLocalDescription(sdp);
        this.opts.signaling.send({
          type: "answer",
          from: this.opts.selfId,
          to: this.opts.peerId,
          sdp,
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
