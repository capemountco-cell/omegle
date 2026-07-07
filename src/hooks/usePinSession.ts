// Wires the PinService into React. Ensures a PIN exists for the current
// guest session, subscribes to inbound requests, and exposes a small API
// for the "Join by PIN" flow.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getPinService,
  type IncomingPinRequest,
  type OutboundPinRequest,
  type PinResponseStatus,
} from "@/services/pinService";
import type { GuestIdentity } from "@/services/guestRegistration";
import { getCachedIdentity } from "@/services/guestRegistration";

interface Args {
  /** Latest identity — usually from useVideoChat. Falls back to cache. */
  identity?: GuestIdentity | null;
  /** When true, we're actively waiting to be matched by PIN. */
  enabled?: boolean;
  onResponse?: (requestId: string, status: PinResponseStatus) => void;
}

export function usePinSession({ identity, enabled = true, onResponse }: Args) {
  const [pin, setPin] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<IncomingPinRequest | null>(null);
  const [outbound, setOutbound] = useState<OutboundPinRequest | null>(null);
  const service = getPinService();
  const onResponseRef = useRef(onResponse);
  useEffect(() => {
    onResponseRef.current = onResponse;
  }, [onResponse]);

  // Ensure PIN + subscribe when we have an identity.
  useEffect(() => {
    if (!enabled) return;
    const id = identity ?? getCachedIdentity();
    if (!id) return;
    let cancelled = false;
    void service
      .attach(id)
      .then((p) => {
        if (!cancelled) setPin(p);
      })
      .catch((err) => {
        console.error("[pin] attach failed", err);
      });
    const unsub = service.subscribe({
      onIncoming: (req) => setIncoming(req),
      onResponse: (rid, status) => {
        setOutbound((cur) => (cur?.requestId === rid ? null : cur));
        onResponseRef.current?.(rid, status);
      },
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [identity, enabled, service]);

  // Auto-expire incoming after its deadline.
  useEffect(() => {
    if (!incoming) return;
    const remaining = Math.max(0, incoming.expiresAt - Date.now());
    const t = setTimeout(() => setIncoming((cur) => (cur?.requestId === incoming.requestId ? null : cur)), remaining);
    return () => clearTimeout(t);
  }, [incoming]);

  // Auto-expire outbound after its deadline.
  useEffect(() => {
    if (!outbound) return;
    const remaining = Math.max(0, outbound.expiresAt - Date.now());
    const t = setTimeout(() => {
      setOutbound((cur) => {
        if (cur?.requestId !== outbound.requestId) return cur;
        onResponseRef.current?.(cur.requestId, "expired");
        return null;
      });
    }, remaining);
    return () => clearTimeout(t);
  }, [outbound]);

  const requestJoin = useCallback(
    async (rawPin: string) => {
      const res = await service.requestJoin(rawPin);
      setOutbound(res);
      return res;
    },
    [service],
  );

  const respond = useCallback(
    async (requestId: string, accept: boolean) => {
      await service.respond(requestId, accept);
      setIncoming((cur) => (cur?.requestId === requestId ? null : cur));
    },
    [service],
  );

  const cancelOutbound = useCallback(async () => {
    if (!outbound) return;
    await service.cancelOutbound(outbound.requestId);
    setOutbound(null);
  }, [outbound, service]);

  const dismissIncoming = useCallback(() => setIncoming(null), []);

  return {
    pin,
    incoming,
    outbound,
    requestJoin,
    respond,
    cancelOutbound,
    dismissIncoming,
  };
}
