// Lightweight runtime invariant helper for the connection state machine.
//
// In dev/test: throws so bugs surface loud.
// In prod:     logs a warning + reports via analytics; NEVER throws (the
//              chat flow must always recover to Searching, never dead-end).
//
// Use with `assertInvariant(cond, "human message", { context })`.
import { trackEvent } from "@/lib/analytics";

const isProd =
  typeof import.meta !== "undefined" &&
  (import.meta as { env?: { PROD?: boolean } }).env?.PROD === true;

export function assertInvariant(
  condition: unknown,
  message: string,
  context?: Record<string, unknown>,
): asserts condition {
  if (condition) return;
  const detail = context ? ` ${JSON.stringify(context)}` : "";
  const full = `[invariant] ${message}${detail}`;
  // eslint-disable-next-line no-console
  console.warn(full);
  try {
    trackEvent("invariant_violation", { message, ...context });
  } catch {
    /* analytics is best-effort */
  }
  if (!isProd) {
    throw new Error(full);
  }
}
