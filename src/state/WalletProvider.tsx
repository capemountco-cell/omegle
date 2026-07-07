// Central wallet state. Every coin read / spend / refund / purchase flows
// through this provider — nothing else calls the wallet RPCs directly.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  getBalance,
  spendCoins as spendCoinsRpc,
  refundCoins as refundCoinsRpc,
  startCoinPackCheckout,
} from "@/lib/wallet";
import type { CoinPackId } from "@/lib/coinPacks";
import { getCachedIdentity } from "@/services/guestRegistration";
import { supabase } from "@/integrations/supabase/client";

export interface SpendOptions {
  amount: number;
  reason: string;
  metadata?: Record<string, unknown>;
}

interface WalletContextValue {
  balance: number;
  loading: boolean;
  refresh: () => Promise<void>;
  /**
   * Spend coins. Returns the new balance on success, null on
   * "insufficient_funds" (caller should trigger the paywall).
   * Throws for other errors.
   */
  spend: (opts: SpendOptions) => Promise<number | null>;
  /** Return coins previously spent — used by consent flows. */
  refund: (opts: SpendOptions) => Promise<number>;
  /** Opens the wallet sheet (pack cards). */
  openWallet: () => void;
  /** Opens the "not enough coins" paywall for a specific attempted action. */
  openPaywall: (actionLabel: string, required: number) => void;
  /** Kicks off a Stripe Checkout session for a pack. */
  buy: (packId: CoinPackId) => Promise<void>;
  /** Registers a listener for sheet state — used by <WalletSheets />. */
  _sheetState: SheetState;
  _closeSheet: () => void;
}

type SheetState =
  | { kind: "none" }
  | { kind: "wallet" }
  | { kind: "paywall"; actionLabel: string; required: number };

const WalletContext = createContext<WalletContextValue | null>(null);

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside <WalletProvider>");
  return ctx;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [balance, setBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [sheet, setSheet] = useState<SheetState>({ kind: "none" });
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const next = await getBalance();
      if (mounted.current) setBalance(next);
    } catch (err) {
      console.warn("[wallet] balance fetch failed", err);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  // Initial load.
  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
    };
  }, [refresh]);

  // Live realtime updates when coins are credited (Stripe webhook writes to
  // `wallets`) — keeps the pill in sync without polling.
  useEffect(() => {
    const identity = getCachedIdentity();
    if (!identity) return;
    const channel = supabase
      .channel(`wallet:${identity.anonymousId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "wallets",
          filter: `anonymous_id=eq.${identity.anonymousId}`,
        },
        (payload) => {
          const row = payload.new as { balance?: number } | null;
          if (row && typeof row.balance === "number") {
            setBalance(row.balance);
          } else {
            void refresh();
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [refresh]);

  // Handle Stripe return: refresh balance + toast.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const purchase = params.get("purchase");
    if (!purchase) return;
    if (purchase === "success") {
      toast.success("Coins added to your wallet");
      void refresh();
    } else if (purchase === "cancelled") {
      toast("Purchase cancelled");
    }
    params.delete("purchase");
    params.delete("pack");
    const qs = params.toString();
    window.history.replaceState(
      {},
      "",
      window.location.pathname + (qs ? `?${qs}` : ""),
    );
  }, [refresh]);

  const spend = useCallback<WalletContextValue["spend"]>(
    async ({ amount, reason, metadata }) => {
      try {
        const next = await spendCoinsRpc(amount, reason, metadata ?? {});
        setBalance(next);
        return next;
      } catch (err) {
        const message = err instanceof Error ? err.message : "spend_failed";
        if (message === "insufficient_funds") return null;
        throw err;
      }
    },
    [],
  );

  const refund = useCallback<WalletContextValue["refund"]>(
    async ({ amount, reason, metadata }) => {
      const next = await refundCoinsRpc(amount, reason, metadata ?? {});
      setBalance(next);
      return next;
    },
    [],
  );

  const buy = useCallback(async (packId: CoinPackId) => {
    await startCoinPackCheckout(packId);
  }, []);

  const openWallet = useCallback(() => setSheet({ kind: "wallet" }), []);
  const openPaywall = useCallback(
    (actionLabel: string, required: number) =>
      setSheet({ kind: "paywall", actionLabel, required }),
    [],
  );
  const closeSheet = useCallback(() => setSheet({ kind: "none" }), []);

  const value = useMemo<WalletContextValue>(
    () => ({
      balance,
      loading,
      refresh,
      spend,
      refund,
      openWallet,
      openPaywall,
      buy,
      _sheetState: sheet,
      _closeSheet: closeSheet,
    }),
    [balance, loading, refresh, spend, refund, openWallet, openPaywall, buy, sheet, closeSheet],
  );

  return (
    <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
  );
}
