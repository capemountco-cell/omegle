// Shared coin-pack + premium-action config. Amounts and prices live here so the
// server-side checkout endpoint and the client purchase UI stay in sync.

export type CoinPackId = "starter" | "popular" | "best_value";

export interface CoinPack {
  id: CoinPackId;
  label: string;
  coins: number;
  /** Price in the smallest currency unit (cents for USD). */
  amountCents: number;
  currency: "usd";
}

export const COIN_PACKS: Record<CoinPackId, CoinPack> = {
  starter: {
    id: "starter",
    label: "Starter",
    coins: 25,
    amountCents: 99,
    currency: "usd",
  },
  popular: {
    id: "popular",
    label: "Popular",
    coins: 150,
    amountCents: 499,
    currency: "usd",
  },
  best_value: {
    id: "best_value",
    label: "Best Value",
    coins: 400,
    amountCents: 999,
    currency: "usd",
  },
};

export const COIN_PACK_LIST: CoinPack[] = Object.values(COIN_PACKS);

export function getCoinPack(id: string): CoinPack | undefined {
  return (COIN_PACKS as Record<string, CoinPack>)[id];
}

/* --------------------------- Premium actions ---------------------------- */

export type PremiumActionId =
  | "mutual_reveal"
  | "spotlight"
  | "super_spotlight";

export interface PremiumAction {
  id: PremiumActionId;
  label: string;
  cost: number;
  /** Duration in minutes for time-boxed actions, undefined for one-shots. */
  durationMinutes?: number;
  description: string;
}

export const PREMIUM_ACTIONS: Record<PremiumActionId, PremiumAction> = {
  mutual_reveal: {
    id: "mutual_reveal",
    label: "Mutual Reveal Request",
    cost: 10,
    description: "Ask your match to reveal their camera together.",
  },
  spotlight: {
    id: "spotlight",
    label: "Spotlight",
    cost: 10,
    durationMinutes: 15,
    description: "15 minutes of priority matching.",
  },
  super_spotlight: {
    id: "super_spotlight",
    label: "Super Spotlight",
    cost: 20,
    durationMinutes: 30,
    description: "30 minutes of highest priority matching.",
  },
};
