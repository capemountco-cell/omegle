import { cn } from "@/lib/utils";

interface Props {
  muted: boolean;
  cameraOff: boolean;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onNext: () => void;
  onReport: () => void;
  onEnd: () => void;
}

export function BottomControls({
  muted,
  cameraOff,
  onToggleMute,
  onToggleCamera,
  onNext,
  onReport,
  onEnd,
}: Props) {
  return (
    <div className="absolute inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-md items-center justify-between gap-2 rounded-full border border-white/10 bg-black/50 p-2 backdrop-blur-xl">
        <CtrlButton onClick={onToggleMute} active={muted} label="Mute">
          {muted ? "🔇" : "🎙️"}
        </CtrlButton>
        <CtrlButton
          onClick={onToggleCamera}
          active={cameraOff}
          label="Camera"
        >
          {cameraOff ? "📷" : "🎥"}
        </CtrlButton>
        <button
          onClick={onNext}
          className="mx-1 flex h-14 flex-1 items-center justify-center rounded-full bg-white font-semibold text-black transition hover:bg-white/90"
        >
          Next →
        </button>
        <CtrlButton onClick={onReport} label="Report">
          ⚠️
        </CtrlButton>
        <CtrlButton onClick={onEnd} label="End" danger>
          ✕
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
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className={cn(
        "flex h-12 w-12 items-center justify-center rounded-full border text-lg transition",
        danger
          ? "border-red-500/40 bg-red-500/20 text-red-100 hover:bg-red-500/30"
          : active
            ? "border-white/30 bg-white/20 text-white"
            : "border-white/10 bg-white/5 text-white/90 hover:bg-white/10",
      )}
    >
      {children}
    </button>
  );
}
