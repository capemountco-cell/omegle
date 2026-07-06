// Local report log — later swappable for a real store.
export interface StoredReport {
  id: string;
  createdAt: number;
  sessionId: string;
  reportedUserId: string;
  reason: string;
  notes?: string;
  result?: {
    riskLevel: "low" | "medium" | "high";
    action: string;
    summary: string;
  };
}

const KEY = "reports.log.v1";

export function logReport(r: StoredReport) {
  if (typeof window === "undefined") return;
  try {
    const prev = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    prev.unshift(r);
    window.localStorage.setItem(KEY, JSON.stringify(prev.slice(0, 50)));
  } catch {
    /* ignore */
  }
}

export function listReports(): StoredReport[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}
