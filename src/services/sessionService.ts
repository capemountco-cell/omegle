// Session lifecycle. A "session" is a single chat with one peer.
// A guest may have many sessions across their lifetime.
import { getGuestId } from "@/lib/guestSession";

export interface ChatSession {
  sessionId: string;
  guestId: string;
  peerId: string | null;
  startedAt: number;
}

export function createSession(): ChatSession {
  return {
    sessionId: `s_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`,
    guestId: getGuestId(),
    peerId: null,
    startedAt: Date.now(),
  };
}

export function attachPeer(session: ChatSession, peerId: string): ChatSession {
  return { ...session, peerId };
}
