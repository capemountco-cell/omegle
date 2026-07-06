import { useEffect, useState } from "react";
import { GlassButton } from "./GlassButton";

interface Props {
  onGranted: (stream: MediaStream) => void;
}

type Status = "requesting" | "denied";

export function PermissionGate({ onGranted }: Props) {
  const [status, setStatus] = useState<Status>("requesting");

  const request = async () => {
    setStatus("requesting");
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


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
