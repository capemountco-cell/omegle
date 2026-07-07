// Shared bottom-sheet primitive. Extracted from the hand-rolled modal shells
// in ReportModal / SafetyReminder / InfoSheet / RevealConfirm so every sheet
// in the app inherits the same premium glass look, animations, and a11y.
import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

interface Props {
  open: boolean;
  onClose?: () => void;
  /** When false, tapping the backdrop does not close the sheet. */
  dismissable?: boolean;
  labelledBy?: string;
  /** Wider variant for content-heavy sheets (InfoSheet). */
  size?: "md" | "lg";
  children: ReactNode;
  /** Renders a floating close chip in the top-right. */
  showClose?: boolean;
}

/**
 * Bottom-sheet on mobile, centered dialog on ≥sm.
 * Backdrop tap + Escape close it (when dismissable).
 */
export function Sheet({
  open,
  onClose,
  dismissable = true,
  labelledBy,
  size = "md",
  children,
  showClose = false,
}: Props) {
  useEffect(() => {
    if (!open || !dismissable || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismissable, onClose]);

  if (!open) return null;

  const maxWidth = size === "lg" ? "max-w-lg" : "max-w-md";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-md sm:items-center animate-fade-in"
      onClick={dismissable ? onClose : undefined}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full ${maxWidth} rounded-t-[28px] border border-white/[0.08] bg-neutral-950/95 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.6)] backdrop-blur-2xl sm:rounded-3xl animate-scale-in`}
      >
        {/* iOS-style grab handle, mobile only. */}
        <div
          aria-hidden
          className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15 sm:hidden"
        />
        {showClose && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/60 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
