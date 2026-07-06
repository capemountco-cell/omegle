import { ShieldCheck } from "lucide-react";
import { GlassButton } from "./GlassButton";

interface Props {
  onContinue: () => void;
}

const RULES = [
  "Keep conversations respectful.",
  "Don't share personal information.",
  "Report unsafe behavior — it's anonymous.",
  "18+ only.",
];

/**
 * One-time safety reminder shown before the first chat. Non-blocking after
 * acknowledgement (stored in localStorage).
 */
export function SafetyReminder({ onContinue }: Props) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-md sm:items-center animate-fade-in"
    >
      <div className="w-full max-w-md rounded-t-[28px] border border-white/[0.08] bg-neutral-950/95 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.6)] sm:rounded-3xl animate-scale-in">
        <div className="mb-5 flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.06]"
            style={{ boxShadow: "var(--orbit-glow)" }}
          >
            <ShieldCheck className="h-5 w-5 text-white/85" strokeWidth={1.75} />
          </div>
          <div>
            <h3 id="safety-title" className="text-lg font-semibold tracking-tight text-white">
              Before you start
            </h3>
            <p className="text-xs text-white/50">A quick reminder.</p>
          </div>
        </div>

        <ul className="mb-6 space-y-2.5">
          {RULES.map((r) => (
            <li
              key={r}
              className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-4 py-3 text-[14px] text-white/80"
            >
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-white/50" />
              {r}
            </li>
          ))}
        </ul>

        <GlassButton size="lg" className="w-full" onClick={onContinue}>
          I understand — continue
        </GlassButton>
      </div>
    </div>
  );
}
