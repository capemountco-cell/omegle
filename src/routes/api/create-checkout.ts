// Creates a Stripe Checkout Session for a coin pack purchase.
// Called by the client with { packId, anonymousId }. Server-only STRIPE_SECRET_KEY.
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { COIN_PACKS, type CoinPackId } from "@/lib/coinPacks";

const BodySchema = z.object({
  packId: z.enum(["starter", "popular", "best_value"]),
  anonymousId: z.string().uuid(),
  returnOrigin: z.string().url().optional(),
});

export const Route = createFileRoute("/api/create-checkout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.STRIPE_SECRET_KEY;
        if (!secret) {
          return Response.json(
            { error: "Stripe not configured" },
            { status: 500 },
          );
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "Invalid JSON" }, { status: 400 });
        }
        const parsed = BodySchema.safeParse(body);
        if (!parsed.success) {
          return Response.json({ error: "Invalid input" }, { status: 400 });
        }
        const { packId, anonymousId, returnOrigin } = parsed.data;
        const pack = COIN_PACKS[packId as CoinPackId];

        const origin =
          returnOrigin ??
          request.headers.get("origin") ??
          new URL(request.url).origin;

        const { default: Stripe } = await import("stripe");
        const stripe = new Stripe(secret, { apiVersion: "2025-02-24.acacia" as never });

        try {
          const session = await stripe.checkout.sessions.create({
            mode: "payment",
            payment_method_types: ["card"],
            line_items: [
              {
                quantity: 1,
                price_data: {
                  currency: pack.currency,
                  unit_amount: pack.amountCents,
                  product_data: {
                    name: `${pack.label} — ${pack.coins} coins`,
                  },
                },
              },
            ],
            // Metadata is echoed back on the webhook — this is what the webhook
            // uses to credit coins to the correct guest wallet.
            metadata: {
              anonymous_id: anonymousId,
              pack_id: pack.id,
              coins: String(pack.coins),
            },
            payment_intent_data: {
              metadata: {
                anonymous_id: anonymousId,
                pack_id: pack.id,
                coins: String(pack.coins),
              },
            },
            success_url: `${origin}/?purchase=success&pack=${pack.id}`,
            cancel_url: `${origin}/?purchase=cancelled`,
          });

          return Response.json({ url: session.url, id: session.id });
        } catch (err) {
          const message = err instanceof Error ? err.message : "Stripe error";
          console.error("[create-checkout]", message);
          return Response.json({ error: message }, { status: 502 });
        }
      },
    },
  },
});
