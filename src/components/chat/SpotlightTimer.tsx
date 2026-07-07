// Compact "Spotlight active · Nm left" chip. Renders nothing when inactive
// so callers can drop it anywhere Spotlight is offered.
import { Sparkles } from "lucide-react";
import { useSpotlight } from "@/hooks/useSpotlight";
import { cn } from "@/lib/utils";

interface Props {
  className?: string;
  compact?: boolean;
}

export function SpotlightTimer({ className, compact }: Props) {
  const { active, minutesLeft, msLeft } = useSpotlight();
  if (!active) return null;

  const label =
    msLeft < 60_000
      ? `${Math.ceil(msLeft / 1000)}s left`
      : `${minutesLeft}m left`;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-300/10 text-amber-100 backdrop-blur-2xl animate-float-up",
        compact
          ? "px-2.5 py-1 text-[10.5px] font-semibold tracking-tight"
          : "px-3 py-1.5 text-[11px] font-semibold tracking-tight",
        className,
      )}
    >
      <Sparkles className="h-3 w-3" strokeWidth={2.25} />
      Spotlight active
      <span className="text-amber-200/60">·</span>
      <span className="tabular-nums text-amber-50">{label}</span>
    </div>
  );
}
