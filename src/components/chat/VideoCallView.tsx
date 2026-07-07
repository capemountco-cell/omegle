import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Eye, Globe2, Loader2, Shield, UserRound } from "lucide-react";
import type { GuestFilters } from "@/lib/guestSession";
import { incrementReportsSubmitted } from "@/lib/guestSession";
import type { CameraMode } from "@/lib/cameraMode";
import { submitReport } from "@/lib/safetyService";
import { logReport } from "@/lib/reportService";
import { haptic } from "@/lib/haptics";
import type { ChatContext } from "@/hooks/useVideoChat";
import type { SignalingAdapter } from "@/services/supabaseSignalingService";
import { useMutualReveal } from "@/hooks/useMutualReveal";
import { BottomControls } from "./BottomControls";
import { ReportModal } from "./ReportModal";
import { Reactions } from "./Reactions";
import { Icebreaker } from "./Icebreaker";
import { GlassButton } from "./GlassButton";
import { PremiumActionsMenu } from "./PremiumActionsMenu";
import { MutualRevealSheet } from "./MutualRevealSheet";
import { Sheet } from "./Sheet";
import { DraggableSelfView } from "./DraggableSelfView";
import { SpotlightTimer } from "./SpotlightTimer";

interface Props {
  ctx: ChatContext;
  filters: GuestFilters;
  onNext: () => void;
  onEnd: () => void;
  onCameraModeChange: (m: CameraMode) => void;
  signaling: SignalingAdapter | null;
  selfId: string | null;
}

export function VideoCallView({
  ctx,
  filters,
  onNext,
  onEnd,
  onCameraModeChange,
  signaling,
  selfId,
}: Props) {
  const { localStream, remoteStream, match, state, cameraMode } = ctx;
  const [muted, setMuted] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false);
  const remoteRef = useRef<HTMLVideoElement>(null);

  const reveal = useMutualReveal({
    signaling,
    selfId,
    peerId: match?.peerId ?? null,
    matchId: match?.matchId ?? null,
    active: state === "connected",
    onReveal: onCameraModeChange,
  });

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

  // Camera button cycles between the user's last "visible" mode and off.
  const toggleCamera = () => {
    onCameraModeChange(cameraMode === "off" ? "privacy" : "off");
  };

  const confirmSoloReveal = () => {
    haptic("medium");
    onCameraModeChange("open");
    setRevealOpen(false);
  };

  const handleReport = async (reason: string, notes: string) => {
    const sessionId = match?.matchId ?? "unknown";
    const reportedUserId = match?.peerId ?? "unknown";
    const result = await submitReport({
      sessionId,
      reporterUserId: "self",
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
    incrementReportsSubmitted();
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
  const cameraOff = cameraMode === "off";
  const revealBusy = reveal.state.kind !== "hidden";

  return (
    <div className="relative min-h-dvh bg-black text-white overflow-hidden">
      {/* Remote video */}
      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-neutral-900 via-neutral-950 to-black">
        {showRemote ? (
          <video
            ref={remoteRef}
            autoPlay
            playsInline
            className="h-full w-full object-cover animate-fade-in"
          />
        ) : (
          <div className="flex flex-col items-center gap-4 text-center animate-float-up">
            <div
              className="flex h-20 w-20 items-center justify-center rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-xl"
              style={{ boxShadow: "var(--orbit-glow)" }}
            >
              {state === "connecting" || state === "connected" ? (
                <Loader2 className="h-8 w-8 animate-spin text-white/80" strokeWidth={1.75} />
              ) : (
                <UserRound className="h-9 w-9 text-white/70" strokeWidth={1.5} />
              )}
            </div>
            <p className="max-w-xs text-sm text-white/60">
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

      {/* Metadata + premium action rail */}
      <div className="absolute left-4 right-4 top-[max(1rem,env(safe-area-inset-top))] z-10 flex flex-col items-center gap-2">
        <div className="inline-flex max-w-[calc(100%-1rem)] items-center gap-2 rounded-full border border-white/[0.08] bg-black/50 px-4 py-2 text-xs font-medium tracking-tight backdrop-blur-2xl animate-float-up">
          <Globe2 className="h-3.5 w-3.5 shrink-0 text-white/70" strokeWidth={2} />
          <span className="shrink-0">{peerCountry}</span>
          <span className="shrink-0 text-white/25">·</span>
          <span className="shrink-0 text-white/65">{peerAge}</span>
          {shared.length > 0 && (
            <>
              <span className="shrink-0 text-white/25">·</span>
              <span className="truncate text-white/65">
                {shared.join(" · ")}
              </span>
            </>
          )}
        </div>

        {cameraMode === "privacy" && state === "connected" && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRevealOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[11px] font-semibold tracking-tight text-white/85 backdrop-blur-2xl transition-colors hover:bg-white/[0.1] active:scale-[0.98] animate-float-up"
              aria-label="Reveal your camera"
            >
              <Shield className="h-3 w-3" strokeWidth={2.25} />
              Private
              <span className="text-white/40">·</span>
              <span className="inline-flex items-center gap-0.5 text-white">
                <Eye className="h-3 w-3" strokeWidth={2.25} />
                Reveal
              </span>
            </button>
            <PremiumActionsMenu
              onMutualReveal={() => void reveal.send()}
              revealActive={revealBusy}
            />
          </div>
        )}
      </div>

      {/* Local preview */}
      <div className="absolute right-4 top-[max(4.5rem,calc(env(safe-area-inset-top)+3.5rem))] z-10 h-40 w-28 overflow-hidden rounded-[22px] border border-white/15 bg-black shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)] animate-scale-in">
        {cameraOff ? (
          <div className="flex h-full w-full items-center justify-center bg-white/[0.03]">
            <UserRound className="h-8 w-8 text-white/50" strokeWidth={1.5} />
          </div>
        ) : (
          <LocalPreview
            stream={localStream}
            className="h-full w-full scale-x-[-1]"
          />
        )}
        {cameraMode === "privacy" && !cameraOff && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/60 py-1 text-[10px] font-semibold uppercase tracking-[0.15em] text-white/80 backdrop-blur-md">
            <Shield className="mr-1 h-2.5 w-2.5" strokeWidth={2.5} /> Private
          </div>
        )}
      </div>


      {/* Icebreaker + Reactions layer, floats above bottom controls */}
      <div className="pointer-events-none absolute inset-x-0 bottom-24 z-20 flex flex-col items-center gap-3 px-4">
        {state === "connected" && (
          <>
            <Icebreaker shared={shared} resetKey={match?.peerId ?? "none"} />
            <Reactions />
          </>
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
        canAdvance={state === "connected"}
      />


      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        onSubmit={handleReport}
      />

      <MutualRevealSheet
        state={reveal.state}
        onCancel={reveal.cancel}
        onAccept={reveal.accept}
        onDecline={reveal.decline}
        onClose={reveal.close}
      />

      <Sheet
        open={revealOpen}
        onClose={() => setRevealOpen(false)}
        labelledBy="solo-reveal-title"
      >
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06]">
            <Eye className="h-5 w-5 text-white" strokeWidth={1.75} />
          </span>
          <div>
            <h3 id="solo-reveal-title" className="text-[17px] font-semibold text-white">
              Reveal your camera to this person?
            </h3>
            <p className="mt-1 text-[13px] text-white/55">
              They'll see you clearly. You'll go back to Privacy Mode on your
              next chat.
            </p>
          </div>
        </div>
        <div className="mt-1 flex gap-2">
          <GlassButton
            variant="secondary"
            className="flex-1"
            onClick={() => setRevealOpen(false)}
          >
            Cancel
          </GlassButton>
          <GlassButton className="flex-1" onClick={confirmSoloReveal}>
            Reveal Camera
          </GlassButton>
        </div>
        <p className="mt-3 text-center text-[11px] text-white/40">
          Prefer to reveal together? Try Mutual Reveal for a shared moment.
        </p>
      </Sheet>
    </div>
  );
}
