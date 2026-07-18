/**
 * Lightweight analytics helper. Safe product events only — never PII, PINs,
 * message content, reveal hints, or media details.
 *
 * Sends to Google Analytics (gtag) and Simple Analytics (sa_event) when
 * loaded. No-ops during SSR or when scripts are blocked.
 */

export type AnalyticsEvent =
  | "app_opened"
  | "permission_prompt_viewed"
  | "permission_granted"
  | "filter_setup_started"
  | "search_started"
  | "match_attempted"
  | "match_connected"
  | "match_failed_recovered"
  | "chat_ended"
  | "report_submitted"
  | "wallet_opened"
  | "spotlight_clicked"
  | "coins_checkout_started"
  | "coins_checkout_completed"
  | "invariant_violation";

type SafeParams = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    sa_event?: (name: string, params?: Record<string, unknown>) => void;
  }
}

export function trackEvent(event: AnalyticsEvent, params?: SafeParams): void {
  if (typeof window === "undefined") return;
  try {
    window.gtag?.("event", event, params);
    window.sa_event?.(event, params);
  } catch {
    // Analytics must never break the app.
  }
}
