// Public webhook endpoint for Stripe.
// - Verifies signature with STRIPE_WEBHOOK_SECRET.
// - On `checkout.session.completed`, credits coins to the guest wallet keyed by
//   `metadata.anonymous_id`.
// - Uses the event id as an idempotency key so duplicate deliveries never
//   double-credit (enforced inside the credit_coins_from_stripe RPC).
import { createFileRoute } from "@tanstack/react-router";
import type Stripe from "stripe";

export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.STRIPE_SECRET_KEY;
        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
        if (!secret || !webhookSecret) {
          console.error("[stripe-webhook] missing STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET");
          return new Response("Stripe not configured", { status: 500 });
        }

        const signature = request.headers.get("stripe-signature");
        if (!signature) {
          return new Response("Missing signature", { status: 400 });
        }

        // Raw body is required for signature verification.
        const rawBody = await request.text();

        const { default: Stripe } = await import("stripe");
        const stripe = new Stripe(secret, { apiVersion: "2025-02-24.acacia" as never });

        let event: Stripe.Event;
        try {
          // constructEventAsync works in Cloudflare Workers (WebCrypto).
          event = await stripe.webhooks.constructEventAsync(
            rawBody,
            signature,
            webhookSecret,
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : "verification failed";
          console.error("[stripe-webhook] signature verification failed:", message);
          return new Response(`Webhook Error: ${message}`, { status: 400 });
        }

        if (event.type !== "checkout.session.completed") {
          // Ack all other event types quickly.
          return new Response("ignored", { status: 200 });
        }

        const session = event.data.object as Stripe.Checkout.Session;
        if (session.payment_status !== "paid") {
          return new Response("not paid", { status: 200 });
        }

        const anonymousId = session.metadata?.anonymous_id;
        const coinsRaw = session.metadata?.coins;
        const packId = session.metadata?.pack_id;
        const coins = coinsRaw ? Number.parseInt(coinsRaw, 10) : NaN;

        if (!anonymousId || !Number.isFinite(coins) || coins <= 0) {
          console.error("[stripe-webhook] missing metadata on session", session.id);
          // 200 so Stripe does not retry a malformed event forever.
          return new Response("missing metadata", { status: 200 });
        }

        const { supabaseAdmin } = await import(
          "@/integrations/supabase/client.server"
        );

        const { data, error } = await supabaseAdmin.rpc(
          "credit_coins_from_stripe" as never,
          {
            p_anonymous_id: anonymousId,
            p_amount: coins,
            p_stripe_event_id: event.id,
            p_event_type: event.type,
            p_metadata: {
              pack_id: packId ?? null,
              session_id: session.id,
              amount_total: session.amount_total,
              currency: session.currency,
            },
          } as never,
        );

        if (error) {
          console.error("[stripe-webhook] credit RPC failed:", error.message);
          // 500 so Stripe retries.
          return new Response("credit failed", { status: 500 });
        }

        console.log("[stripe-webhook] processed", event.id, data);
        return new Response("ok", { status: 200 });
      },
    },
  },
});
