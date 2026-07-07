// Guest identity — one-time registration with the backend.
// Stores anonymous_id + server-issued session_id + session_token in localStorage.
// The session_token is the anti-spoof credential the RPCs require.
import { supabase } from "@/integrations/supabase/client";
import type { GuestFilters } from "@/lib/guestSession";

interface GuestIdentity {
  anonymousId: string;
  sessionId: string;
  sessionToken: string;
}

const ANON_KEY = "guest.anonymousId.v1";
const SESSION_KEY = "guest.session.v1"; // {sessionId, sessionToken}

function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  // Fallback (very old browsers)
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getAnonymousId(): string {
  if (typeof window === "undefined") return "ssr";
  let id = window.localStorage.getItem(ANON_KEY);
  if (!id) {
    id = uuid();
    try {
      window.localStorage.setItem(ANON_KEY, id);
    } catch {
      /* ignore */
    }
  }
  return id;
}

function loadSession(): { sessionId: string; sessionToken: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.sessionId && parsed?.sessionToken) return parsed;
  } catch {
    /* ignore */
  }
  return null;
}

// Lightweight subscribers notified whenever the cached identity changes, so
// long-lived consumers (e.g. the PIN provider) can attach the moment a guest
// session first exists — without polling.
const identityListeners = new Set<(id: GuestIdentity) => void>();

export function onIdentity(cb: (id: GuestIdentity) => void): () => void {
  identityListeners.add(cb);
  const cached = getCachedIdentity();
  if (cached) cb(cached);
  return () => {
    identityListeners.delete(cb);
  };
}

function saveSession(s: { sessionId: string; sessionToken: string }) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
  const id: GuestIdentity = {
    anonymousId: getAnonymousId(),
    sessionId: s.sessionId,
    sessionToken: s.sessionToken,
  };
  identityListeners.forEach((cb) => cb(id));
}

function toBackendFilters(f: GuestFilters) {
  return {
    country: f.country,
    gender: f.gender,
    preferred_gender: f.matchWith,
    age_range: f.ageRange,
    interests: f.interests,
  };
}

/**
 * Register (or re-register with fresh filters) the guest with the backend.
 * Returns the session identity used by every subsequent RPC.
 */
export async function registerGuest(
  filters: GuestFilters,
): Promise<GuestIdentity> {
  const anonymousId = getAnonymousId();
  const { data, error } = await supabase.rpc("register_guest", {
    p_anonymous_id: anonymousId,
    p_filters: toBackendFilters(filters),
    p_age_confirmed: filters.ageConfirmed,
  });
  if (error) throw new Error(error.message);
  const payload = data as { session_id: string; session_token: string };
  const identity: GuestIdentity = {
    anonymousId,
    sessionId: payload.session_id,
    sessionToken: payload.session_token,
  };
  saveSession({
    sessionId: identity.sessionId,
    sessionToken: identity.sessionToken,
  });
  return identity;
}

/** Returns cached identity if present, else null. */
export function getCachedIdentity(): GuestIdentity | null {
  const s = loadSession();
  if (!s) return null;
  return {
    anonymousId: getAnonymousId(),
    sessionId: s.sessionId,
    sessionToken: s.sessionToken,
  };
}

export type { GuestIdentity };
export { toBackendFilters };
