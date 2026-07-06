import { useEffect, useRef, useState } from "react";
import { GlassButton } from "./GlassButton";

interface Props {
  onGranted: (stream: MediaStream) => void;
  children?: React.ReactNode;
}

type Status = "idle" | "requesting" | "granted" | "denied";

export function PermissionGate({ onGranted }: Props) {
  const [status, setStatus] = useState<Status>("idle");
  const streamRef = useRef<MediaStream | null>(null);

  const request = async () => {
    setStatus("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      streamRef.current = stream;
      setStatus("granted");
      onGranted(stream);
    } catch {
      setStatus("denied");
    }
  };

  useEffect(() => {
    void request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (status === "granted") return null;

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 px-6 text-center">
      <div className="text-5xl">🎥</div>
      <h2 className="text-2xl font-semibold text-white">
        {status === "denied" ? "Access needed" : "Setting up your camera"}
      </h2>
      <p className="max-w-sm text-base text-white/70">
        {status === "denied"
          ? "Camera and microphone access are required to start a video chat."
          : "We'll ask for camera and mic permission next."}
      </p>
      {status === "denied" && (
        <GlassButton onClick={request} size="lg">
          Try Again
        </GlassButton>
      )}
    </div>
  );
}
