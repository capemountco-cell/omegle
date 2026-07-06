// Simple client-side icebreaker suggestions. Optional & dismissible.
// Picks one line based on the first shared interest, with a generic fallback.

const BY_INTEREST: Record<string, string[]> = {
  Music: [
    "Ask them what they've been listening to lately.",
    "Ask what song is stuck in their head right now.",
  ],
  Gaming: [
    "Ask what game they're playing right now.",
    "Ask about the last game that surprised them.",
  ],
  Travel: [
    "Ask about their favorite travel destination.",
    "Ask where they'd fly tomorrow if they could.",
  ],
  Anime: [
    "Ask what anime they'd recommend to someone new.",
    "Ask which character they relate to most.",
  ],
  Fitness: [
    "Ask what their current workout routine looks like.",
    "Ask what sport they'd love to try.",
  ],
  Movies: [
    "Ask about the last movie they couldn't stop thinking about.",
    "Ask what they're planning to watch this week.",
  ],
  Art: [
    "Ask what they're creating lately.",
    "Ask about an artist they've discovered recently.",
  ],
  Business: [
    "Ask what they're working on right now.",
    "Ask what problem they wish someone would solve.",
  ],
  Languages: [
    "Ask what language they'd love to learn next.",
    "Ask how to say hello in their favorite language.",
  ],
};

const GENERIC = [
  "Ask them what made them smile today.",
  "Ask what they're looking forward to this week.",
  "Ask what part of the world they're chatting from.",
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function getIcebreaker(shared: string[]): string {
  for (const interest of shared) {
    const options = BY_INTEREST[interest];
    if (options?.length) return pick(options);
  }
  return pick(GENERIC);
}
