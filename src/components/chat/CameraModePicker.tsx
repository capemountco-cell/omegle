import { Eye, EyeOff, VideoOff } from "lucide-react";
import type { CameraMode } from "@/lib/cameraMode";
import { CAMERA_MODE_COPY } from "@/lib/cameraMode";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";

interface Props {
  value: CameraMode;
  onChange: (m: CameraMode) => void;
}

const OPTIONS: {
  value: CameraMode;
  Icon: typeof Eye;
}[] = [
  { value: "privacy", Icon: EyeOff },
  { value: "open", Icon: Eye },
  { value: "off", Icon: VideoOff },
];

export function CameraModePicker({ value, onChange }: Props) {
  return (
    <div className="flex flex-col gap-2">
      {OPTIONS.map(({ value: v, Icon }) => {
        const active = value === v;
        const copy = CAMERA_MODE_COPY[v];
        return (
          <button
            key={v}
            type="button"
            onClick={() => {
              if (!active) haptic("light");
              onChange(v);
            }}
            aria-pressed={active}
            className={cn(
              "group flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors",
              active
                ? "border-white/30 bg-white/[0.07]"
                : "border-white/[0.08] bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]",
            )}
          >
            <span
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors",
                active
                  ? "border-white/25 bg-white/10 text-white"
                  : "border-white/10 bg-white/[0.03] text-white/70",
              )}
            >
              <Icon className="h-4.5 w-4.5" strokeWidth={1.75} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[14px] font-semibold text-white">
                {copy.label}
              </span>
              <span className="text-[12.5px] leading-snug text-white/55">
                {copy.description}
              </span>
            </span>
            <span
              className={cn(
                "h-4 w-4 shrink-0 rounded-full border transition-colors",
                active
                  ? "border-white bg-white"
                  : "border-white/25 bg-transparent",
              )}
              aria-hidden
            />
          </button>
        );
      })}
    </div>
  );
}
