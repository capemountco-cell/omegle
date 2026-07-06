import { useEffect, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import type { GuestFilters } from "@/lib/guestSession";
import { loadFilters, saveFilters } from "@/lib/guestSession";
import { GlassButton } from "./GlassButton";
import { PermissionGate } from "./PermissionGate";
import { FilterSetup } from "./FilterSetup";
import { SearchingState } from "./SearchingState";
import { VideoCallView } from "./VideoCallView";

type Phase = "landing" | "permission" | "setup" | "searching" | "chatting";

export function VideoChatPage() {
  const [phase, setPhase] = useState<Phase>("landing");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [filters, setFilters] = useState<GuestFilters>(() => loadFilters());

  useEffect(() => {
    setFilters(loadFilters());
  }, []);

  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [stream]);

  const startFlow = () => setPhase("permission");
  const onGranted = (s: MediaStream) => {
    setStream(s);
    setPhase("setup");
  };
  const onStartSearching = (f: GuestFilters) => {
    saveFilters(f);
    setFilters(f);
    setPhase("searching");
  };

  return (
    <div className="min-h-screen bg-black text-white antialiased">
      {phase === "landing" && <Landing onStart={startFlow} />}
      {phase === "permission" && <PermissionGate onGranted={onGranted} />}
      {phase === "setup" && (
        <FilterSetup initial={filters} onStart={onStartSearching} />
      )}
      {phase === "searching" && (
        <SearchingState
          filters={filters}
          localStream={stream}
          onCancel={() => setPhase("setup")}
          onMatched={() => setPhase("chatting")}
        />
      )}
      {phase === "chatting" && (
        <VideoCallView
          filters={filters}
          localStream={stream}
          onNext={() => setPhase("searching")}
          onEnd={() => setPhase("setup")}
        />
      )}
      <Toaster />
    </div>
  );
}

function Landing({ onStart }: { onStart: () => void }) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden px-6 pt-[max(3rem,env(safe-area-inset-top))]">
      <div className="pointer-events-none absolute -left-32 top-20 h-96 w-96 rounded-full bg-white/5 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 bottom-20 h-96 w-96 rounded-full bg-white/5 blur-3xl" />

      <div className="relative flex flex-1 flex-col justify-between">
        <div className="pt-8">
          <p className="text-sm uppercase tracking-[0.3em] text-white/40">
            Anonymous · 18+
          </p>
          <h1 className="mt-4 text-5xl font-semibold leading-tight tracking-tight">
            Meet people
            <br />
            around the world
            <br />
            <span className="text-white/60">instantly.</span>
          </h1>
        </div>

        <div className="flex flex-col gap-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
          <GlassButton size="lg" className="w-full" onClick={onStart}>
            Start Chatting
          </GlassButton>
          <div className="flex justify-center gap-6 text-sm text-white/50">
            <button className="hover:text-white/80">Safety</button>
            <button className="hover:text-white/80">Rules</button>
          </div>
        </div>
      </div>
    </div>
  );
}
