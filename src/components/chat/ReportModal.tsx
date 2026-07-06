import { useState } from "react";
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center">
      <div className="w-full max-w-md rounded-t-3xl border border-white/10 bg-neutral-950 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-xl font-semibold text-white">Report user</h3>
          <button
            onClick={onClose}
            className="text-white/60 hover:text-white"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="mb-4 flex flex-col gap-2">
          {REPORT_REASONS.map((r) => (
            <label
              key={r.value}
              className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 text-sm transition ${
                reason === r.value
                  ? "border-white bg-white/10 text-white"
                  : "border-white/10 bg-white/5 text-white/80 hover:bg-white/10"
              }`}
            >
              <input
                type="radio"
                name="reason"
                value={r.value}
                checked={reason === r.value}
                onChange={() => setReason(r.value)}
                className="accent-white"
              />
              {r.label}
            </label>
          ))}
        </div>

        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Additional details (optional)"
          rows={3}
          className="mb-4 w-full resize-none rounded-2xl border border-white/10 bg-white/5 p-3 text-sm text-white placeholder:text-white/40 outline-none focus:border-white/30"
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
