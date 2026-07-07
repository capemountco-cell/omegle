// Client-side wallet helpers: read balance, spend coins, start a checkout.
import { supabase } from "@/integrations/supabase/client";
import { getAnonymousId, getCachedIdentity } from "@/services/guestRegistration";
import type { CoinPackId } from "@/lib/coinPacks";

export async function getBalance(): Promise<number> {
  const anonymousId = getAnonymousId();
  const { data, error } = await supabase.rpc("get_wallet_balance" as never, {
    p_anonymous_id: anonymousId,
  } as never);
  if (error) throw new Error(error.message);
  return typeof data === "number" ? data : 0;
}

export async function spendCoins(
  amount: number,
  reason: string,
  metadata: Record<string, unknown> = {},
): Promise<number> {
  const identity = getCachedIdentity();
  if (!identity) throw new Error("guest_not_registered");
  const { data, error } = await supabase.rpc("spend_coins" as never, {
    p_session_id: identity.sessionId,
    p_session_token: identity.sessionToken,
    p_amount: amount,
    p_reason: reason,
    p_metadata: metadata,
  } as never);
  if (error) throw new Error(error.message);
  return typeof data === "number" ? data : 0;
}

export async function refundCoins(
  amount: number,
  reason: string,
  metadata: Record<string, unknown> = {},
): Promise<number> {
  const identity = getCachedIdentity();
  if (!identity) throw new Error("guest_not_registered");
  const { data, error } = await supabase.rpc("refund_coins" as never, {
    p_session_id: identity.sessionId,
    p_session_token: identity.sessionToken,
    p_amount: amount,
    p_reason: reason,
    p_metadata: metadata,
  } as never);
  if (error) throw new Error(error.message);
  return typeof data === "number" ? data : 0;
}

/** Creates a Stripe Checkout session server-side and redirects the browser. */
export async function startCoinPackCheckout(packId: CoinPackId): Promise<void> {
  const anonymousId = getAnonymousId();
  const res = await fetch("/api/create-checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      packId,
      anonymousId,
      returnOrigin: window.location.origin,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `checkout_failed_${res.status}`);
  }
  const { url } = (await res.json()) as { url?: string };
  if (!url) throw new Error("no_checkout_url");
  window.location.href = url;
}
