import { useEffect, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import type { GuestFilters } from "@/lib/guestSession";
import { loadFilters, saveFilters } from "@/lib/guestSession";
import { useVideoChat } from "@/hooks/useVideoChat";
import { GlassButton } from "./GlassButton";
import { PermissionGate } from "./PermissionGate";
import { FilterSetup } from "./FilterSetup";
import { SearchingState } from "./SearchingState";
import { VideoCallView } from "./VideoCallView";
import { AuroraBackdrop } from "./AuroraBackdrop";

type Phase = "landing" | "permission" | "setup" | "chat";

export function VideoChatPage() {
  const [phase, setPhase] = useState<Phase>("landing");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [filters, setFilters] = useState<GuestFilters>(() => loadFilters());

  useEffect(() => {
    setFilters(loadFilters());
  }, []);

  // Free camera when we leave the app entirely.
  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [stream]);

  const { ctx, startSearching, next, end, cancelSearch } = useVideoChat({
    localStream: stream,
    filters,
  });

  const startFlow = () => setPhase("permission");
  const onGranted = (s: MediaStream) => {
    setStream(s);
    setPhase("setup");
  };
  const onStartSearching = (f: GuestFilters) => {
    saveFilters(f);
    setFilters(f);
    setPhase("chat");
    // Hook reads latest filters/stream via refs, so this is safe to call now.
    void startSearching();
  };


  const backToSetup = () => {
    end();
    setPhase("setup");
  };

  return (
    <div className="min-h-screen bg-black text-white antialiased">
      {phase === "landing" && <Landing onStart={startFlow} />}
      {phase === "permission" && <PermissionGate onGranted={onGranted} />}
      {phase === "setup" && (
        <FilterSetup initial={filters} onStart={onStartSearching} />
      )}
      {phase === "chat" && (
        <ChatPhase
          ctx={ctx}
          filters={filters}
          onCancel={() => {
            cancelSearch();
            setPhase("setup");
          }}
          onNext={next}
          onEnd={backToSetup}
          onRetry={() => void startSearching()}
        />
      )}
      <Toaster />
    </div>
  );
}

function ChatPhase({
  ctx,
  filters,
  onCancel,
  onNext,
  onEnd,
  onRetry,
}: {
  ctx: ReturnType<typeof useVideoChat>["ctx"];
  filters: GuestFilters;
  onCancel: () => void;
  onNext: () => void;
  onEnd: () => void;
  onRetry: () => void;
}) {
  if (
    ctx.state === "idle" ||
    ctx.state === "searching" ||
    ctx.state === "matched" ||
    (ctx.state === "connecting" && !ctx.remoteStream)
  ) {
    return (
      <SearchingState
        filters={filters}
        localStream={ctx.localStream}
        state={ctx.state === "idle" ? "searching" : ctx.state}
        onCancel={onCancel}
      />
    );
  }

  if (ctx.state === "error") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <h2 className="text-2xl font-semibold text-white">Connection error</h2>
        <p className="max-w-sm text-white/70">
          {ctx.errorMessage ?? "Something went wrong."}
        </p>
        <div className="flex gap-3">
          <GlassButton variant="secondary" onClick={onEnd}>
            Back
          </GlassButton>
          <GlassButton onClick={onRetry}>Try again</GlassButton>
        </div>
      </div>
    );
  }

  if (ctx.state === "ended") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <h2 className="text-2xl font-semibold text-white">Session ended</h2>
        <p className="text-white/70">Find another match?</p>
        <div className="flex gap-3">
          <GlassButton variant="secondary" onClick={onEnd}>
            Home
          </GlassButton>
          <GlassButton onClick={onRetry}>Next person</GlassButton>
        </div>
      </div>
    );
  }

  return (
    <VideoCallView ctx={ctx} filters={filters} onNext={onNext} onEnd={onEnd} />
  );
}

function Landing({ onStart }: { onStart: () => void }) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden px-6 pt-[max(3rem,env(safe-area-inset-top))]">
      <AuroraBackdrop />

      <div className="relative flex flex-1 flex-col justify-between animate-float-up">
        <div className="pt-6">
          <div className="flex items-center gap-2 text-white/70">
            <div
              className="h-7 w-7 rounded-full border border-white/20"
              style={{
                background:
                  "conic-gradient(from 220deg, var(--orbit-accent), var(--orbit-accent-2), var(--orbit-accent-3), var(--orbit-accent))",
              }}
            />
            <span className="text-sm font-medium tracking-[0.2em]">ORBIT</span>
          </div>

          <p className="mt-10 text-xs uppercase tracking-[0.28em] text-white/40">
            Anonymous · 18+
          </p>
          <h1 className="mt-3 text-[2.75rem] font-semibold leading-[1.05] tracking-tight">
            Meet people
            <br />
            around the world
            <br />
            <span className="text-white/50">instantly.</span>
          </h1>
          <p className="mt-5 max-w-xs text-[15px] leading-relaxed text-white/60">
            A calm, guest-first way to have a real conversation with someone
            new — no accounts, no noise.
          </p>
        </div>

        <div className="flex flex-col gap-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
          <GlassButton size="lg" className="w-full" onClick={onStart}>
            Start Chatting
          </GlassButton>
          <div className="flex justify-center gap-6 text-sm text-white/50">
            <button className="transition-colors hover:text-white/85">
              Safety
            </button>
            <span className="text-white/20">·</span>
            <button className="transition-colors hover:text-white/85">
              Rules
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

