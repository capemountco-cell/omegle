import { useCallback, useState } from "react";

const REACTIONS = ["👋", "😂", "❤️", "👍", "✨"] as const;

interface FloatingReaction {
  id: number;
  emoji: string;
  offset: number; // horizontal jitter in %
}

interface Props {
  className?: string;
}

/**
 * Lightweight local-only reaction bar. Tapping an emoji spawns a
 * short floating animation above the bar. No peer transmission yet.
 */
export function Reactions({ className = "" }: Props) {
  const [items, setItems] = useState<FloatingReaction[]>([]);

  const spawn = useCallback((emoji: string) => {
    const id = Date.now() + Math.random();
    const offset = (Math.random() - 0.5) * 40; // -20% .. +20%
    setItems((prev) => [...prev, { id, emoji, offset }]);
    window.setTimeout(() => {
      setItems((prev) => prev.filter((i) => i.id !== id));
    }, 1900);
  }, []);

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
            onClick={() => spawn(emoji)}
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
