// Client-facing safety service. Persists the report to the DB via a
// SECURITY DEFINER RPC (report_user), then asks the server-side Grok
// route for a moderation recommendation. Persistence must not depend on
// Grok being available.
import { supabase } from "@/integrations/supabase/client";
import { getCachedIdentity } from "@/services/guestRegistration";

export interface ReportPayload {
  sessionId: string; // active_matches.id (or "unknown")
  reporterUserId: string;
  reportedUserId: string; // guest_sessions.id of the reported peer
  reason: string;
  notes?: string;
  metadata?: Record<string, unknown>;
}

export interface ModerationResult {
  riskLevel: "low" | "medium" | "high";
  action: "none" | "warn" | "disconnect" | "ban_review";
  summary: string;
}

async function persistReport(payload: ReportPayload): Promise<void> {
  const id = getCachedIdentity();
  if (!id) return; // guest never registered — nothing to persist server-side
  const matchId = payload.sessionId === "unknown" ? null : payload.sessionId;
  const reported = payload.reportedUserId === "unknown"
    ? null
    : payload.reportedUserId;
  try {
    await supabase.rpc("report_user", {
      p_session_id: id.sessionId,
      p_session_token: id.sessionToken,
      p_reported_session: reported as string,
      p_match_id: matchId as string,
      p_reason: payload.reason,
      p_notes: (payload.notes ?? null) as string,
    });
  } catch (err) {
    console.error("[safety] persist failed", err);
  }
}


export async function submitReport(
  payload: ReportPayload,
): Promise<ModerationResult> {
  // Fire persistence in parallel with moderation lookup; persistence must
  // succeed even if Grok is unreachable.
  const persist = persistReport(payload);
  try {
    const res = await fetch("/api/moderate-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`Status ${res.status}`);
    await persist;
    return (await res.json()) as ModerationResult;
  } catch {
    await persist;
    return {
      riskLevel: "low",
      action: "warn",
      summary: "Report received. Moderation service unavailable.",
    };
  }
}


export const REPORT_REASONS = [
  { value: "nudity", label: "Nudity / sexual behavior" },
  { value: "harassment", label: "Harassment" },
  { value: "hate", label: "Hate speech" },
  { value: "spam", label: "Spam / scam" },
  { value: "underage", label: "Underage user" },
  { value: "violence", label: "Violence / threat" },
  { value: "other", label: "Other" },
] as const;
