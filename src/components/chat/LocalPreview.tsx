import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

interface Props {
  stream: MediaStream | null;
  className?: string;
  muted?: boolean;
}

export function LocalPreview({ stream, className, muted = true }: Props) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={cn("object-cover", className)}
    />
  );
}
