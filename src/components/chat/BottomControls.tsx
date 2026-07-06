import { cn } from "@/lib/utils";
import { haptic, type HapticIntensity } from "@/lib/haptics";
import { Flag, Mic, MicOff, SkipForward, Video, VideoOff, X } from "lucide-react";

interface Props {
  muted: boolean;
  cameraOff: boolean;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onNext: () => void;
  onReport: () => void;
  onEnd: () => void;
  canAdvance?: boolean;
}

export function BottomControls({
  muted,
  cameraOff,
  onToggleMute,
  onToggleCamera,
  onNext,
  onReport,
  onEnd,
  canAdvance = true,
}: Props) {
  return (
    <div className="absolute inset-x-0 bottom-0 z-20 px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-md items-center gap-1.5 rounded-[28px] border border-white/[0.08] bg-black/55 p-2 backdrop-blur-2xl shadow-[0_20px_60px_-20px_rgba(0,0,0,0.8)]">
        <CtrlButton onClick={onToggleMute} active={muted} label="Mute">
          {muted ? (
            <MicOff className="h-5 w-5" strokeWidth={1.75} />
          ) : (
            <Mic className="h-5 w-5" strokeWidth={1.75} />
          )}
        </CtrlButton>
        <CtrlButton
          onClick={onToggleCamera}
          active={cameraOff}
          label="Camera"
        >
          {cameraOff ? (
            <VideoOff className="h-5 w-5" strokeWidth={1.75} />
          ) : (
            <Video className="h-5 w-5" strokeWidth={1.75} />
          )}
        </CtrlButton>

        <button
          onClick={() => {
            if (!canAdvance) return;
            haptic("medium");
            onNext();
          }}
          disabled={!canAdvance}
          className="mx-0.5 flex h-14 flex-1 items-center justify-center gap-2 rounded-full bg-white text-[15px] font-semibold tracking-tight text-black transition-all duration-200 hover:bg-white/95 active:scale-[0.98] shadow-[0_10px_30px_-10px_rgba(255,255,255,0.5)] disabled:opacity-50 disabled:pointer-events-none disabled:shadow-none"
          aria-label="Next"
        >
          Next
          <SkipForward className="h-4 w-4" strokeWidth={2.25} />
        </button>


        <CtrlButton onClick={onReport} label="Report" haptic="heavy">
          <Flag className="h-5 w-5" strokeWidth={1.75} />
        </CtrlButton>
        <CtrlButton onClick={onEnd} label="End" danger haptic="heavy">
          <X className="h-5 w-5" strokeWidth={2} />
        </CtrlButton>
      </div>
    </div>
  );
}

function CtrlButton({
  children,
  onClick,
  active,
  danger,
  label,
  haptic: hapticIntensity = "light",
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  label: string;
  haptic?: HapticIntensity;
}) {
  return (
    <button
      onClick={() => {
        haptic(hapticIntensity);
        onClick();
      }}
      aria-label={label}
      className={cn(
        "flex h-12 w-12 shrink-0 items-center justify-center rounded-full border transition-all duration-200 active:scale-[0.94]",
        danger
          ? "border-red-500/25 bg-red-500/10 text-red-200 hover:bg-red-500/20"
          : active
            ? "border-white/25 bg-white/15 text-white"
            : "border-white/[0.08] bg-white/[0.04] text-white/85 hover:border-white/20 hover:bg-white/[0.08]",
      )}
    >
      {children}
    </button>
  );
}
