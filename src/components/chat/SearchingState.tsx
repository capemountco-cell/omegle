import type { GuestFilters } from "@/lib/guestSession";
import type { ChatState } from "@/hooks/useVideoChat";
import { LocalPreview } from "./LocalPreview";
import { GlassButton } from "./GlassButton";

interface Props {
  filters: GuestFilters;
  localStream: MediaStream | null;
  state: ChatState;
  onCancel: () => void;
}

const LABELS: Partial<Record<ChatState, { title: string; sub: string }>> = {
  searching: {
    title: "Finding someone…",
    sub: "Matching you with a great conversation.",
  },
  matched: {
    title: "Match found",
    sub: "Preparing your connection…",
  },
  connecting: {
    title: "Connecting…",
    sub: "Establishing a secure link.",
  },
};

export function SearchingState({ filters, localStream, state, onCancel }: Props) {
  const label = LABELS[state] ?? LABELS.searching!;

  const chips = [
    filters.matchWith,
    filters.ageRange,
    filters.country === "all" ? "worldwide" : filters.country,
    ...filters.interests.slice(0, 3),
  ];

  return (
    <div className="relative flex min-h-screen flex-col bg-black">
      <LocalPreview
        stream={localStream}
        className="absolute inset-0 h-full w-full opacity-40"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/60 to-black/90" />

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
        <div className="relative flex h-24 w-24 items-center justify-center">
          <div className="absolute inset-0 animate-ping rounded-full bg-white/10" />
          <div className="absolute inset-3 animate-pulse rounded-full bg-white/20" />
          <div className="relative h-8 w-8 rounded-full bg-white" />
        </div>
        <h2 className="text-2xl font-semibold text-white">{label.title}</h2>
        <p className="text-white/60">{label.sub}</p>

        <div className="mt-2 flex max-w-sm flex-wrap justify-center gap-2">
          {chips.map((c) => (
            <span
              key={c}
              className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/70 backdrop-blur"
            >
              {c}
            </span>
          ))}
        </div>

        <p className="mt-4 max-w-xs text-xs text-white/40">
          Demo mode · matching runs locally in your browser. Open a second tab
          to pair with yourself.
        </p>
      </div>


      <div className="relative z-10 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <GlassButton
          variant="secondary"
          size="lg"
          className="w-full"
          onClick={onCancel}
        >
          Cancel
        </GlassButton>
      </div>
    </div>
  );
}
