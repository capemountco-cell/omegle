// Persistent guest identity + filter preferences.
// Guest ID lives in localStorage; a fresh session ID is minted per chat.
export type Gender = "male" | "female" | "other";
export type MatchWith = "everyone" | "male" | "female";
export type AgeRange = "18-24" | "25-34" | "35-44" | "45+";

export interface GuestFilters {
  gender: Gender;
  matchWith: MatchWith;
  ageRange: AgeRange;
  country: string;
  interests: string[];
  ageConfirmed: boolean;
}

const FILTERS_KEY = "guest.filters.v1";
const GUEST_ID_KEY = "guest.id.v1";

export const defaultFilters: GuestFilters = {
  gender: "other",
  matchWith: "everyone",
  ageRange: "18-24",
  country: "all",
  interests: [],
  ageConfirmed: false,
};

export function loadFilters(): GuestFilters {
  if (typeof window === "undefined") return defaultFilters;
  try {
    const raw = window.localStorage.getItem(FILTERS_KEY);
    if (!raw) return defaultFilters;
    return { ...defaultFilters, ...JSON.parse(raw), ageConfirmed: false };
  } catch {
    return defaultFilters;
  }
}

export function saveFilters(f: GuestFilters) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FILTERS_KEY, JSON.stringify(f));
  } catch {
    /* ignore */
  }
}

/** Persistent anonymous guest ID (stable across sessions). */
export function getGuestId(): string {
  if (typeof window === "undefined") return "ssr";
  let id = window.localStorage.getItem(GUEST_ID_KEY);
  if (!id) {
    id = `guest_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    try {
      window.localStorage.setItem(GUEST_ID_KEY, id);
    } catch {
      /* ignore */
    }
  }
  return id;
}

/* ------------------------------------------------------------------ */
/*                     Lightweight session memory                      */
/*  Stats + interest combo history + one-time safety acknowledgement.  */
/*  We only store lightweight strings/counters — no video/audio/chat.  */
/* ------------------------------------------------------------------ */

const STATS_KEY = "guest.stats.v1";
const INTEREST_HISTORY_KEY = "guest.interestHistory.v1";
const SAFETY_ACK_KEY = "guest.safetyAck.v1";

export interface GuestStats {
  chatsStarted: number;
  reportsSubmitted: number;
}

const defaultStats: GuestStats = { chatsStarted: 0, reportsSubmitted: 0 };

export function getStats(): GuestStats {
  if (typeof window === "undefined") return defaultStats;
  try {
    const raw = window.localStorage.getItem(STATS_KEY);
    if (!raw) return defaultStats;
    return { ...defaultStats, ...JSON.parse(raw) };
  } catch {
    return defaultStats;
  }
}

function saveStats(s: GuestStats) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STATS_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function incrementChatsStarted() {
  const s = getStats();
  saveStats({ ...s, chatsStarted: s.chatsStarted + 1 });
}

export function incrementReportsSubmitted() {
  const s = getStats();
  saveStats({ ...s, reportsSubmitted: s.reportsSubmitted + 1 });
}

export function getInterestHistory(): string[][] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(INTEREST_HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function pushInterestCombo(interests: string[]) {
  if (typeof window === "undefined") return;
  if (interests.length === 0) return;
  const key = [...interests].sort().join("|");
  const history = getInterestHistory();
  const deduped = history.filter((h) => [...h].sort().join("|") !== key);
  const next = [interests, ...deduped].slice(0, 5);
  try {
    window.localStorage.setItem(INTEREST_HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export function hasAcknowledgedSafety(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SAFETY_ACK_KEY) === "1";
  } catch {
    return false;
  }
}

export function acknowledgeSafety() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAFETY_ACK_KEY, "1");
  } catch {
    /* ignore */
  }
}




export const INTEREST_OPTIONS = [
  "Music",
  "Gaming",
  "Travel",
  "Anime",
  "Fitness",
  "Movies",
  "Art",
  "Business",
  "Languages",
];

export const COUNTRY_OPTIONS = [
  { value: "all", label: "All Countries" },
  { value: "US", label: "United States" },
  { value: "GB", label: "United Kingdom" },
  { value: "DE", label: "Germany" },
  { value: "FR", label: "France" },
  { value: "BR", label: "Brazil" },
  { value: "IN", label: "India" },
  { value: "JP", label: "Japan" },
  { value: "KR", label: "South Korea" },
  { value: "MX", label: "Mexico" },
];
