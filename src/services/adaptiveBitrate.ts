// Adaptive bitrate/resolution controller. Polls RTCPeerConnection.getStats()
// on an interval and adjusts the video (and to a lesser degree audio) sender
// encoder parameters based on observed network conditions.
//
// Signals we watch:
//   - outbound-rtp video: bytesSent (→ actual send bitrate), retransmittedBytesSent
//   - remote-inbound-rtp video: fractionLost, jitter, roundTripTime
//   - candidate-pair (nominated): availableOutgoingBitrate, currentRoundTripTime
//
// Strategy (simple AIMD with tiered resolution caps):
//   - Good  (loss < 2%, rtt < 200ms): additive increase toward tier ceiling.
//   - Warn  (loss 2-8% or rtt 200-400ms): hold.
//   - Bad   (loss > 8% or rtt > 400ms): multiplicative decrease (×0.6),
//     drop resolution/framerate tier if we hit the floor.
//
// We never touch tracks or renegotiate — everything happens through
// RTCRtpSender.setParameters + scaleResolutionDownBy so it's cheap and
// works mid-call regardless of the current camera mode.

interface Tier {
  maxBitrate: number;
  maxFramerate: number;
  scaleResolutionDownBy: number;
  label: string;
}

// Ordered high → low. Index moves down on sustained congestion.
const VIDEO_TIERS: Tier[] = [
  { maxBitrate: 2_500_000, maxFramerate: 30, scaleResolutionDownBy: 1, label: "720p30" },
  { maxBitrate: 1_500_000, maxFramerate: 30, scaleResolutionDownBy: 1, label: "720p30·1.5M" },
  { maxBitrate: 900_000, maxFramerate: 24, scaleResolutionDownBy: 1.5, label: "480p24" },
  { maxBitrate: 500_000, maxFramerate: 20, scaleResolutionDownBy: 2, label: "360p20" },
  { maxBitrate: 250_000, maxFramerate: 15, scaleResolutionDownBy: 3, label: "240p15" },
  { maxBitrate: 120_000, maxFramerate: 12, scaleResolutionDownBy: 4, label: "180p12" },
];

const AUDIO_HI = 128_000;
const AUDIO_LO = 24_000;

const POLL_MS = 1500;
// Degrade fast (one bad sample is enough on severe congestion), recover slow
// to avoid oscillation. A "hold" window after a downgrade prevents immediate
// re-upgrade thrash.
const BAD_HITS_TO_DEGRADE = 1;
const GOOD_HITS_TO_UPGRADE = 5;
const COOLDOWN_AFTER_DEGRADE_MS = 8000;

interface Sample {
  bitrateBps: number;
  fractionLost: number; // 0..1
  rttMs: number;
  availableOutgoingBps: number | null;
}

export interface AdaptiveEvent {
  tier: string;
  bitrate: number;
  loss: number;
  rttMs: number;
}

export interface AdaptiveSample {
  /** Current tier label (e.g. "720p30"). */
  tier: string;
  /** Ceiling bitrate for the current tier, bps. */
  tierBitrate: number;
  /** Measured outbound video bitrate over the last poll window, bps. */
  bitrateBps: number;
  /** Remote-reported fraction lost, 0..1. */
  loss: number;
  /** Round-trip time, ms. */
  rttMs: number;
  /** GCC estimate when available, bps. */
  availableOutgoingBps: number | null;
  /** Coarse health bucket for UI. */
  health: "good" | "fair" | "poor";
}

export interface AdaptiveOptions {
  /** Fires only when the video tier changes. Good for logs / toasts. */
  onChange?: (e: AdaptiveEvent) => void;
  /** Fires on every poll tick with the latest measurement. */
  onSample?: (s: AdaptiveSample) => void;
}

export class AdaptiveBitrateController {
  private timer: ReturnType<typeof setInterval> | null = null;
  private tierIdx = 0;
  private badHits = 0;
  private goodHits = 0;
  private lastBytesSent = 0;
  private lastSampleAt = 0;
  private stopped = false;
  private lastDegradeAt = 0;

  constructor(
    private pc: RTCPeerConnection,
    private opts: AdaptiveOptions = {},
  ) {}

  start() {
    if (this.timer) return;
    this.lastSampleAt = performance.now();
    this.timer = setInterval(() => void this.tick(), POLL_MS);
  }

  stop() {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private videoSender(): RTCRtpSender | null {
    return this.pc.getSenders().find((s) => s.track?.kind === "video") ?? null;
  }

  private audioSender(): RTCRtpSender | null {
    return this.pc.getSenders().find((s) => s.track?.kind === "audio") ?? null;
  }

  private async collect(): Promise<Sample | null> {
    let stats: RTCStatsReport;
    try {
      stats = await this.pc.getStats(this.videoSender()?.track ?? null);
    } catch {
      return null;
    }

    let bytesSent = 0;
    let fractionLost = 0;
    let rttMs = 0;
    let availableOutgoingBps: number | null = null;
    let sawRemoteInbound = false;

    stats.forEach((r: unknown) => {
      const s = r as Record<string, unknown> & { type?: string; kind?: string };
      if (s.type === "outbound-rtp" && s.kind === "video") {
        bytesSent += Number(s.bytesSent ?? 0);
      } else if (s.type === "remote-inbound-rtp" && s.kind === "video") {
        const fl = Number(s.fractionLost ?? 0);
        const rtt = Number(s.roundTripTime ?? 0);
        fractionLost = Math.max(fractionLost, fl);
        rttMs = Math.max(rttMs, rtt * 1000);
        sawRemoteInbound = true;
      } else if (
        s.type === "candidate-pair" &&
        (s.nominated === true || s.state === "succeeded")
      ) {
        if (typeof s.availableOutgoingBitrate === "number") {
          availableOutgoingBps = s.availableOutgoingBitrate as number;
        }
        if (!sawRemoteInbound && typeof s.currentRoundTripTime === "number") {
          rttMs = Math.max(rttMs, (s.currentRoundTripTime as number) * 1000);
        }
      }
    });

    const now = performance.now();
    const dt = (now - this.lastSampleAt) / 1000;
    const bitrateBps =
      dt > 0 && this.lastBytesSent > 0
        ? ((bytesSent - this.lastBytesSent) * 8) / dt
        : 0;
    this.lastBytesSent = bytesSent;
    this.lastSampleAt = now;

    return { bitrateBps, fractionLost, rttMs, availableOutgoingBps };
  }

  private async tick() {
    if (this.stopped) return;
    const sample = await this.collect();
    if (!sample) return;

    const { fractionLost, rttMs, availableOutgoingBps } = sample;

    // Classify network health.
    const bad =
      fractionLost > 0.08 ||
      rttMs > 400 ||
      (availableOutgoingBps !== null &&
        availableOutgoingBps > 0 &&
        availableOutgoingBps < VIDEO_TIERS[this.tierIdx].maxBitrate * 0.5);
    const warn =
      !bad &&
      (fractionLost > 0.02 ||
        rttMs > 200 ||
        (availableOutgoingBps !== null &&
          availableOutgoingBps > 0 &&
          availableOutgoingBps < VIDEO_TIERS[this.tierIdx].maxBitrate * 0.8));

    if (bad) {
      this.badHits += 1;
      this.goodHits = 0;
    } else if (!warn) {
      this.goodHits += 1;
      this.badHits = 0;
    } else {
      this.badHits = Math.max(0, this.badHits - 1);
      this.goodHits = 0;
    }

    const now = performance.now();
    let nextIdx = this.tierIdx;
    if (this.badHits >= BAD_HITS_TO_DEGRADE && nextIdx < VIDEO_TIERS.length - 1) {
      nextIdx += 1;
      this.badHits = 0;
      this.lastDegradeAt = now;
    } else if (
      this.goodHits >= GOOD_HITS_TO_UPGRADE &&
      nextIdx > 0 &&
      now - this.lastDegradeAt >= COOLDOWN_AFTER_DEGRADE_MS
    ) {
      nextIdx -= 1;
      this.goodHits = 0;
    }

    if (nextIdx !== this.tierIdx) {
      this.tierIdx = nextIdx;
      await this.applyVideoTier(VIDEO_TIERS[this.tierIdx]);
      await this.applyAudioForTier(this.tierIdx);
      this.opts.onChange?.({
        tier: VIDEO_TIERS[this.tierIdx].label,
        bitrate: VIDEO_TIERS[this.tierIdx].maxBitrate,
        loss: fractionLost,
        rttMs,
      });
    }

    // Per-tick sample for the in-call HUD.
    this.opts.onSample?.({
      tier: VIDEO_TIERS[this.tierIdx].label,
      tierBitrate: VIDEO_TIERS[this.tierIdx].maxBitrate,
      bitrateBps: sample.bitrateBps,
      loss: fractionLost,
      rttMs,
      availableOutgoingBps,
      health: bad ? "poor" : warn ? "fair" : "good",
    });
  }

  private async applyVideoTier(tier: Tier) {
    const sender = this.videoSender();
    if (!sender) return;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings.forEach((enc) => {
        enc.maxBitrate = tier.maxBitrate;
        enc.maxFramerate = tier.maxFramerate;
        enc.scaleResolutionDownBy = tier.scaleResolutionDownBy;
      });
      params.degradationPreference = "balanced";
      await sender.setParameters(params);
    } catch {
      /* ignore */
    }
  }

  private async applyAudioForTier(idx: number) {
    const sender = this.audioSender();
    if (!sender) return;
    // Only drop audio when we're already deep in degradation tiers, so voice
    // stays intelligible even on rough networks.
    const target = idx >= 4 ? AUDIO_LO : idx >= 3 ? 40_000 : AUDIO_HI;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings.forEach((enc) => {
        enc.maxBitrate = target;
      });
      await sender.setParameters(params);
    } catch {
      /* ignore */
    }
  }
}
