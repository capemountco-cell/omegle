import { useEffect, useState } from "react";
import { Video, VideoOff } from "lucide-react";
import { GlassButton } from "./GlassButton";
import { AuroraBackdrop } from "./AuroraBackdrop";

interface Props {
  onGranted: (stream: MediaStream) => void;
}

type Status = "requesting" | "denied";

export function PermissionGate({ onGranted }: Props) {
  const [status, setStatus] = useState<Status>("requesting");
  const [showRetry, setShowRetry] = useState(false);

  const request = async () => {
    setStatus("requesting");
    setShowRetry(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      onGranted(stream);
    } catch {
      setStatus("denied");
    }
  };

  useEffect(() => {
    void request();
    // If the browser prompt lingers unanswered, surface a manual trigger.
    const t = setTimeout(() => setShowRetry(true), 4000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const denied = status === "denied";

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center gap-7 overflow-hidden px-6 text-center">
      <AuroraBackdrop />
      <div className="relative z-10 flex flex-col items-center gap-6 animate-float-up">
        <div
          className="relative flex h-24 w-24 items-center justify-center rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-xl"
          style={{ boxShadow: "var(--orbit-glow)" }}
        >
          {denied ? (
            <VideoOff className="h-10 w-10 text-white/80" strokeWidth={1.5} />
          ) : (
            <Video className="h-10 w-10 text-white animate-breathe" strokeWidth={1.5} />
          )}
        </div>
        <div className="max-w-sm space-y-2">
          <h2 className="text-2xl font-semibold tracking-tight text-white">
            {denied ? "Camera access needed" : "Setting up your camera"}
          </h2>
          <p className="text-[15px] leading-relaxed text-white/60">
            {denied
              ? "Camera and microphone access are required to start a video chat. Enable them in your browser settings, then try again."
              : "Allow camera and microphone access in your browser to continue."}
          </p>
        </div>
        {(denied || showRetry) && (
          <GlassButton onClick={request} size="lg">
            {denied ? "Try again" : "Request access"}
          </GlassButton>
        )}
      </div>
    </div>
  );
}
