import { useEffect, useMemo, useState } from "react";
import { Lightbulb, X } from "lucide-react";
import { getIcebreaker } from "@/lib/icebreakers";

interface Props {
  shared: string[];
  /** Reset when this key changes (new match). */
  resetKey: string | number;
}

/**
 * Subtle, dismissible icebreaker chip shown during connecting/connected.
 * Optional — never blocks the call.
 */
export function Icebreaker({ shared, resetKey }: Props) {
  const [dismissed, setDismissed] = useState(false);
  const line = useMemo(() => getIcebreaker(shared), [shared, resetKey]);

  useEffect(() => {
    setDismissed(false);
  }, [resetKey]);

  if (dismissed) return null;

  return (
    <div className="pointer-events-auto mx-auto flex max-w-sm items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-black/55 px-3.5 py-2.5 text-left backdrop-blur-2xl animate-float-up">
      <Lightbulb
        className="mt-0.5 h-4 w-4 shrink-0 text-white/60"
        strokeWidth={1.75}
      />
      <p className="flex-1 text-[13px] leading-snug text-white/80">{line}</p>
      <button
        onClick={() => setDismissed(true)}
        aria-label="Dismiss icebreaker"
        className="-mr-1 shrink-0 rounded-full p-1 text-white/45 transition-colors hover:bg-white/10 hover:text-white/80"
      >
        <X className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
    </div>
  );
}
