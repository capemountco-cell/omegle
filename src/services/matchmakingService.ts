// Matchmaking.
//
// ⚠️ LOCAL MOCK. Queue lives in a BroadcastChannel and only sees other tabs
// in the same browser. Replace with a real backend queue (Redis / Postgres /
// service) later — the Matchmaker API and MatchResult shape stay the same.
//
// Filter constraints loosen every 4s so users never wait forever, and
// caller/callee is chosen deterministically so both peers agree.
import type { GuestFilters } from "@/lib/guestSession";


export interface QueueEntry {
  guestId: string;
  filters: GuestFilters;
  enqueuedAt: number;
}

export interface MatchResult {
  peerId: string;
  isCaller: boolean;
  peerFilters: GuestFilters;
  sharedInterests: string[];
}

interface Announce {
  kind: "announce" | "withdraw" | "pair";
  entry?: QueueEntry;
  guestId?: string;
  // pair fields
  a?: string;
  b?: string;
  callerId?: string;
  aFilters?: GuestFilters;
  bFilters?: GuestFilters;
}

const CHANNEL_NAME = "orbit.matchmaking.v1";

function genderMatches(a: GuestFilters, b: GuestFilters): boolean {
  const aWants = a.matchWith;
  const bWants = b.matchWith;
  const aOk = aWants === "everyone" || aWants === b.gender;
  const bOk = bWants === "everyone" || bWants === a.gender;
  return aOk && bOk;
}

function score(a: GuestFilters, b: GuestFilters, strictness: number): number {
  // strictness: 0 = strict, higher = looser. Returns -Infinity if hard reject.
  if (!genderMatches(a, b)) return -Infinity;

  let s = 0;
  if (a.ageRange === b.ageRange) s += 3;
  else if (strictness < 1) return -Infinity;

  if (a.country === "all" || b.country === "all" || a.country === b.country) {
    s += 2;
  } else if (strictness < 2) {
    return -Infinity;
  }

  const shared = a.interests.filter((i) => b.interests.includes(i));
  s += shared.length;
  return s;
}

export function sharedInterests(a: GuestFilters, b: GuestFilters): string[] {
  return a.interests.filter((i) => b.interests.includes(i));
}

export class Matchmaker {
  private channel: BroadcastChannel | null = null;
  private waiting = new Map<string, QueueEntry>();
  private selfEntry: QueueEntry | null = null;
  private strictness = 0;
  private strictnessTimer: ReturnType<typeof setInterval> | null = null;
  private resolver: ((r: MatchResult) => void) | null = null;
  private cancelled = false;

  async findMatch(entry: QueueEntry): Promise<MatchResult> {
    if (typeof window === "undefined") {
      return new Promise(() => {}); // never resolves on SSR
    }

    this.selfEntry = entry;
    this.cancelled = false;
    this.strictness = 0;
    this.channel = new BroadcastChannel(CHANNEL_NAME);

    this.channel.onmessage = (e: MessageEvent<Announce>) => {
      const msg = e.data;
      if (!msg) return;

      if (msg.kind === "announce" && msg.entry && msg.entry.guestId !== entry.guestId) {
        this.waiting.set(msg.entry.guestId, msg.entry);
        this.tryPair();
      } else if (msg.kind === "withdraw" && msg.guestId) {
        this.waiting.delete(msg.guestId);
      } else if (
        msg.kind === "pair" &&
        msg.a &&
        msg.b &&
        (msg.a === entry.guestId || msg.b === entry.guestId)
      ) {
        this.waiting.clear();
        const peerId = msg.a === entry.guestId ? msg.b : msg.a;
        const peerFilters =
          msg.a === entry.guestId ? msg.bFilters! : msg.aFilters!;
        this.resolveMatch({
          peerId,
          isCaller: msg.callerId === entry.guestId,
          peerFilters,
          sharedInterests: sharedInterests(entry.filters, peerFilters),
        });
      }
    };

    // Announce presence
    this.channel.postMessage({ kind: "announce", entry } satisfies Announce);

    // Progressively loosen: strict -> allow age mismatch -> allow country mismatch -> anyone
    this.strictnessTimer = setInterval(() => {
      this.strictness = Math.min(3, this.strictness + 1);
      this.tryPair();
    }, 4000);

    // After long wait, try again
    this.tryPair();

    return new Promise<MatchResult>((resolve) => {
      this.resolver = resolve;
    });
  }

  private tryPair() {
    if (!this.selfEntry || !this.channel) return;
    let best: { entry: QueueEntry; score: number } | null = null;
    for (const other of this.waiting.values()) {
      const s = score(this.selfEntry.filters, other.filters, this.strictness);
      if (s === -Infinity) continue;
      if (!best || s > best.score) best = { entry: other, score: s };
    }
    if (!best) return;

    // Deterministic caller so both peers agree.
    const callerId =
      this.selfEntry.guestId < best.entry.guestId
        ? this.selfEntry.guestId
        : best.entry.guestId;

    this.channel.postMessage({
      kind: "pair",
      a: this.selfEntry.guestId,
      b: best.entry.guestId,
      callerId,
      aFilters: this.selfEntry.filters,
      bFilters: best.entry.filters,
    } satisfies Announce);
  }

  private resolveMatch(r: MatchResult) {
    this.cleanupChannel();
    this.resolver?.(r);
    this.resolver = null;
  }

  cancel() {
    if (this.cancelled) return;
    this.cancelled = true;
    if (this.selfEntry && this.channel) {
      this.channel.postMessage({
        kind: "withdraw",
        guestId: this.selfEntry.guestId,
      } satisfies Announce);
    }
    this.cleanupChannel();
    this.resolver = null;
  }

  private cleanupChannel() {
    if (this.strictnessTimer) {
      clearInterval(this.strictnessTimer);
      this.strictnessTimer = null;
    }
    this.channel?.close();
    this.channel = null;
    this.waiting.clear();
    this.selfEntry = null;
  }
}
