import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Globe2, Loader2, UserRound } from "lucide-react";
import type { GuestFilters } from "@/lib/guestSession";
import { submitReport } from "@/lib/safetyService";
import { logReport } from "@/lib/reportService";
import type { ChatContext } from "@/hooks/useVideoChat";
import { LocalPreview } from "./LocalPreview";
import { BottomControls } from "./BottomControls";
import { ReportModal } from "./ReportModal";


interface Props {
  ctx: ChatContext;
  filters: GuestFilters;
  onNext: () => void;
  onEnd: () => void;
}

export function VideoCallView({ ctx, filters, onNext, onEnd }: Props) {
  const { localStream, remoteStream, match, session, state } = ctx;
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const remoteRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (remoteRef.current && remoteStream) {
      remoteRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  const toggleMute = () => {
    if (!localStream) return;
    const next = !muted;
    localStream.getAudioTracks().forEach((t) => (t.enabled = !next));
    setMuted(next);
  };
  const toggleCamera = () => {
    if (!localStream) return;
    const next = !cameraOff;
    localStream.getVideoTracks().forEach((t) => (t.enabled = !next));
    setCameraOff(next);
  };

  const handleReport = async (reason: string, notes: string) => {
    const sessionId = session?.sessionId ?? "unknown";
    const reportedUserId = match?.peerId ?? "unknown";
    const result = await submitReport({
      sessionId,
      reporterUserId: session?.guestId ?? "unknown",
      reportedUserId,
      reason,
      notes,
      metadata: filters as unknown as Record<string, unknown>,
    });
    logReport({
      id: `r_${Date.now()}`,
      createdAt: Date.now(),
      sessionId,
      reportedUserId,
      reason,
      notes,
      result,
    });
    toast.success(
      "Report submitted. Thanks for helping keep the community safe.",
    );
    setReportOpen(false);
    onEnd();
  };

  const peerCountry = match?.peerFilters.country ?? "—";
  const peerAge = match?.peerFilters.ageRange ?? "—";
  const shared = match?.sharedInterests ?? [];

  const showRemote = !!remoteStream && state === "connected";

  return (
    <div className="relative min-h-screen bg-black text-white">
      {/* Remote video */}
      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-neutral-900 via-neutral-950 to-black">
        {showRemote ? (
          <video
            ref={remoteRef}
            autoPlay
            playsInline
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="text-center opacity-60">
            <div className="mb-3 text-5xl">👤</div>
            <p className="text-sm text-white/70">
              {state === "connected"
                ? "Waiting for remote video…"
                : state === "connecting"
                  ? "Connecting…"
                  : state === "ended"
                    ? "Session ended"
                    : state === "error"
                      ? ctx.errorMessage ?? "Connection error"
                      : "Preparing…"}
            </p>
          </div>
        )}
      </div>

      {/* Metadata */}
      <div className="absolute left-4 right-4 top-[max(1rem,env(safe-area-inset-top))] z-10">
        <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-white/10 bg-black/50 px-4 py-2 text-sm backdrop-blur-xl">
          <span className="font-medium">{peerCountry}</span>
          <span className="text-white/40">·</span>
          <span className="text-white/70">{peerAge}</span>
          {shared.length > 0 && (
            <>
              <span className="text-white/40">·</span>
              <span className="text-white/70">{shared.join(", ")}</span>
            </>
          )}
        </div>
      </div>

      {/* Local preview */}
      <div className="absolute right-4 top-[max(4rem,calc(env(safe-area-inset-top)+3rem))] z-10 h-40 w-28 overflow-hidden rounded-2xl border border-white/20 bg-black shadow-2xl">
        {cameraOff ? (
          <div className="flex h-full w-full items-center justify-center text-2xl">
            🎥
          </div>
        ) : (
          <LocalPreview stream={localStream} className="h-full w-full" />
        )}
      </div>

      <BottomControls
        muted={muted}
        cameraOff={cameraOff}
        onToggleMute={toggleMute}
        onToggleCamera={toggleCamera}
        onNext={onNext}
        onReport={() => setReportOpen(true)}
        onEnd={onEnd}
      />

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        onSubmit={handleReport}
      />
    </div>
  );
}
