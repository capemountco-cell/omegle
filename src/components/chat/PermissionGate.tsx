import { useState } from "react";
import { Mic, Video, VideoOff } from "lucide-react";
import { GlassButton } from "./GlassButton";
import { AuroraBackdrop } from "./AuroraBackdrop";

interface Props {
  onGranted: (stream: MediaStream) => void;
}

type Status = "explain" | "requesting" | "denied";

export function PermissionGate({ onGranted }: Props) {
  const [status, setStatus] = useState<Status>("explain");

  const request = async () => {
    setStatus("requesting");
    try {
      // Request HD video + high-quality stereo audio. The browser picks the
      // best supported profile; ideal/advanced values are hints, not hard
      // requirements, so this stays compatible with lower-end devices.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280, max: 1920 },
          height: { ideal: 720, max: 1080 },
          frameRate: { ideal: 30, max: 30 },
          facingMode: "user",
        },
        audio: {
          // Standard MediaTrackConstraints — request the strongest DSP the
          // browser supports. Voice-focused: mono at 48 kHz gives WebRTC the
          // cleanest input for Opus + the built-in AEC/NS/AGC pipeline.
          echoCancellation: { ideal: true },
          noiseSuppression: { ideal: true },
          autoGainControl: { ideal: true },
          channelCount: { ideal: 1 },
          sampleRate: { ideal: 48000 },
          sampleSize: { ideal: 16 },
          // Chromium-specific hints (safe to include; ignored elsewhere).
          // Enables the higher-quality NS2 / AGC2 / typing-noise pipeline.
          ...({
            googEchoCancellation: true,
            googEchoCancellation2: true,
            googNoiseSuppression: true,
            googNoiseSuppression2: true,
            googAutoGainControl: true,
            googAutoGainControl2: true,
            googHighpassFilter: true,
            googTypingNoiseDetection: true,
            googAudioMirroring: false,
          } as MediaTrackConstraints),
        },
      });

      // Re-assert on the live track in case the initial capture negotiated
      // relaxed defaults (some browsers do). Failures here are non-fatal.
      const [audioTrack] = stream.getAudioTracks();
      if (audioTrack) {
        try {
          await audioTrack.applyConstraints({
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          });
        } catch {
          /* ignore — browser kept defaults */
        }
      }
      onGranted(stream);
    } catch {
      setStatus("denied");
    }
  };

  const denied = status === "denied";
  const requesting = status === "requesting";

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 text-center">
      <AuroraBackdrop />
      <div className="relative z-10 flex w-full max-w-sm flex-col items-center gap-6 animate-float-up">
        <div
          className="relative flex h-24 w-24 items-center justify-center rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-xl"
          style={{ boxShadow: "var(--orbit-glow)" }}
        >
          {denied ? (
            <VideoOff className="h-10 w-10 text-white/80" strokeWidth={1.5} />
          ) : (
            <Video
              className={`h-10 w-10 text-white ${requesting ? "animate-breathe" : ""}`}
              strokeWidth={1.5}
            />
          )}
        </div>

        <div className="space-y-2.5">
          <h2 className="text-2xl font-semibold tracking-tight text-white">
            {denied
              ? "We can't see or hear you yet"
              : requesting
                ? "Setting up your camera…"
                : "Turn on camera and mic"}
          </h2>
          <p className="text-[15px] leading-relaxed text-white/60">
            {denied
              ? "Camera and microphone are blocked. Enable them in your browser's site settings, then try again."
              : requesting
                ? "Choose Allow when your browser asks."
                : "We need your camera and microphone so you can talk with people around the world. They're only used during active conversations — nothing is recorded."}
          </p>
        </div>

        {status === "explain" && (
          <div className="flex flex-col items-center gap-3 text-xs text-white/45">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <Video className="h-3.5 w-3.5" strokeWidth={2} />
                Camera
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Mic className="h-3.5 w-3.5" strokeWidth={2} />
                Microphone
              </span>
            </div>
          </div>
        )}

        {status === "explain" && (
          <GlassButton onClick={request} size="lg" className="w-full">
            Continue
          </GlassButton>
        )}
        {denied && (
          <GlassButton onClick={request} size="lg" className="w-full">
            Try again
          </GlassButton>
        )}
      </div>
    </div>
  );
}
