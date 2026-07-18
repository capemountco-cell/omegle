import { useCallback, useEffect, useState } from "react";
import type { SignalingAdapter } from "@/services/supabaseSignalingService";

const REACTIONS = ["👋", "😂", "❤️", "👍", "✨"] as const;

interface FloatingReaction {
  id: number;
  emoji: string;
  offset: number; // horizontal jitter in %
  incoming?: boolean;
}

interface Props {
  className?: string;
  signaling?: SignalingAdapter | null;
  selfId?: string | null;
  peerId?: string | null;
}

/**
 * Emoji reaction bar. Taps spawn a local floating animation AND broadcast
 * the emoji to the peer over the signaling channel so they see it too.
 */
export function Reactions({
  className = "",
  signaling,
  selfId,
  peerId,
}: Props) {
  const [items, setItems] = useState<FloatingReaction[]>([]);

  const spawn = useCallback((emoji: string, incoming = false) => {
    const id = Date.now() + Math.random();
    const offset = (Math.random() - 0.5) * 40; // -20% .. +20%
    setItems((prev) => [...prev, { id, emoji, offset, incoming }]);
    window.setTimeout(() => {
      setItems((prev) => prev.filter((i) => i.id !== id));
    }, 1900);
  }, []);

  // Receive peer reactions
  useEffect(() => {
    if (!signaling) return;
    const off = signaling.onMessage((msg) => {
      if (msg.type === "reaction") spawn(msg.emoji, true);
    });
    return off;
  }, [signaling, spawn]);

  const handleTap = (emoji: string) => {
    spawn(emoji, false);
    if (signaling && selfId && peerId) {
      signaling.send({ type: "reaction", from: selfId, to: peerId, emoji });
    }
  };

  return (
    <div className={`pointer-events-none relative ${className}`}>
      {/* Floating layer */}
      <div className="pointer-events-none absolute inset-x-0 bottom-full h-40">
        {items.map((r) => (
          <span
            key={r.id}
            className="absolute bottom-0 left-1/2 text-4xl animate-reaction-float"
            style={{
              transform: `translateX(calc(-50% + ${r.offset}%))`,
              filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.5))",
            }}
          >
            {r.emoji}
          </span>
        ))}
      </div>

      {/* Bar */}
      <div className="pointer-events-auto mx-auto flex w-fit items-center gap-1 rounded-full border border-white/[0.08] bg-black/50 px-2 py-1.5 backdrop-blur-2xl">
        {REACTIONS.map((emoji) => (
          <button
            key={emoji}
            onClick={() => handleTap(emoji)}
            aria-label={`React ${emoji}`}
            className="flex h-9 w-9 items-center justify-center rounded-full text-xl transition-transform duration-150 hover:bg-white/10 active:scale-90"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
