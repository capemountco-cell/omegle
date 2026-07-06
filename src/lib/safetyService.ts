// Client-facing safety service abstraction. Talks to the server route.
export interface ReportPayload {
  sessionId: string;
  reporterUserId: string;
  reportedUserId: string;
  reason: string;
  notes?: string;
  metadata?: Record<string, unknown>;
}

export interface ModerationResult {
  riskLevel: "low" | "medium" | "high";
  action: "none" | "warn" | "disconnect" | "ban_review";
  summary: string;
}

export async function submitReport(
  payload: ReportPayload,
): Promise<ModerationResult> {
  try {
    const res = await fetch("/api/moderate-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`Status ${res.status}`);
    return (await res.json()) as ModerationResult;
  } catch {
    // Fail gracefully — manual reports still work locally.
    return {
      riskLevel: "low",
      action: "warn",
      summary: "Report received locally. Moderation service unavailable.",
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
