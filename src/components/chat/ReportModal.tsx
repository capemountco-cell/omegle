import { useEffect, useState } from "react";
import { Flag, X } from "lucide-react";
import { REPORT_REASONS } from "@/lib/safetyService";
import { GlassButton } from "./GlassButton";

interface Props {
  open: boolean;
  onClose: () => void;
  onSubmit: (reason: string, notes: string) => Promise<void> | void;
}

export function ReportModal({ open, onClose, onSubmit }: Props) {
  const [reason, setReason] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = async () => {
    if (!reason) return;
    setSubmitting(true);
    try {
      await onSubmit(reason, notes);
      setReason("");
      setNotes("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-md sm:items-center animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-[28px] border border-white/[0.08] bg-neutral-950/95 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.6)] backdrop-blur-2xl sm:rounded-3xl animate-scale-in"
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-red-500/25 bg-red-500/10">
              <Flag className="h-4 w-4 text-red-300" strokeWidth={1.75} />
            </div>
            <div>
              <h3 id="report-title" className="text-lg font-semibold tracking-tight text-white">
                Report user
              </h3>
              <p className="text-xs text-white/50">
                Reports are anonymous and reviewed by our safety system.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-white/50 transition-colors hover:text-white"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 flex flex-col gap-1.5">
          {REPORT_REASONS.map((r) => {
            const active = reason === r.value;
            return (
              <label
                key={r.value}
                className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-sm transition-all ${
                  active
                    ? "border-white/40 bg-white/[0.08] text-white"
                    : "border-white/[0.06] bg-white/[0.02] text-white/75 hover:border-white/15 hover:bg-white/[0.05]"
                }`}
              >
                <input
                  type="radio"
                  name="reason"
                  value={r.value}
                  checked={active}
                  onChange={() => setReason(r.value)}
                  className="h-4 w-4 accent-white"
                />
                {r.label}
              </label>
            );
          })}
        </div>

        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Additional details (optional)"
          rows={3}
          className="mb-5 w-full resize-none rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-sm text-white placeholder:text-white/35 outline-none transition-colors focus:border-white/25"
        />

        <div className="flex gap-2">
          <GlassButton
            variant="secondary"
            size="md"
            className="flex-1"
            onClick={onClose}
          >
            Cancel
          </GlassButton>
          <GlassButton
            variant="danger"
            size="md"
            className="flex-1"
            disabled={!reason || submitting}
            onClick={submit}
          >
            {submitting ? "Submitting…" : "Submit report"}
          </GlassButton>
        </div>
      </div>
    </div>
  );
}
