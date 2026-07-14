import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import type { GuestFilters } from "@/lib/guestSession";
import {
  acknowledgeSafety,
  hasAcknowledgedSafety,
  incrementReportsSubmitted,
  loadFilters,
  saveFilters,
} from "@/lib/guestSession";
import { useVideoChat } from "@/hooks/useVideoChat";
import { submitReport } from "@/lib/safetyService";
import { haptic } from "@/lib/haptics";
import type { CameraMode } from "@/lib/cameraMode";
import { loadCameraMode, saveCameraMode } from "@/lib/cameraMode";
import { logReport } from "@/lib/reportService";
import { WalletProvider } from "@/state/WalletProvider";
import { PinProvider } from "@/state/PinProvider";
import type { MatchResult } from "@/services/supabaseMatchmakingService";
import { GlassButton } from "./GlassButton";
import { PinButton } from "./PinButton";
import { PermissionGate } from "./PermissionGate";
import { FilterSetup } from "./FilterSetup";
import { SearchingState } from "./SearchingState";
import { VideoCallView } from "./VideoCallView";

import { SafetyReminder } from "./SafetyReminder";
import { PostChatScreen } from "./PostChatScreen";
import { ReportModal } from "./ReportModal";
import { MatchedTransition } from "./MatchedTransition";
import { InfoSheet, type InfoTopic } from "./InfoSheet";
import { WalletBadge } from "./WalletBadge";
import { WalletSheets } from "./WalletSheets";
import vidmateLogo from "@/assets/vidmate_logo.svg";
import bgImage1 from "@/assets/bg_img.png.asset.json";
import bgImage2 from "@/assets/bg_img2.png.asset.json";

// Alternates onboarding backgrounds so pre-call surfaces feel varied without
// abrupt changes. Every consumer uses the same dark overlay + cross-fade.
const BACKGROUNDS = [bgImage1.url, bgImage2.url] as const;
const bgFor = (phase: string) =>
  BACKGROUNDS[phase.charCodeAt(0) % BACKGROUNDS.length];


type Phase = "landing" | "permission" | "setup" | "chat";

export function VideoChatPage() {
  return (
    <WalletProvider>
      <VideoChatPageInner />
      <WalletSheets />
    </WalletProvider>
  );
}

function VideoChatPageInner() {
  const [phase, setPhase] = useState<Phase>("landing");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [filters, setFilters] = useState<GuestFilters>(() => loadFilters());
  const [cameraMode, setCameraMode] = useState<CameraMode>(() =>
    loadCameraMode(),
  );
  const [showSafety, setShowSafety] = useState(false);
  const [postChatReport, setPostChatReport] = useState(false);
  const pendingFiltersRef = useRef<GuestFilters | null>(null);


  useEffect(() => {
    setFilters(loadFilters());
    setCameraMode(loadCameraMode());
  }, []);

  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [stream]);

  const {
    ctx,
    startSearching,
    connectToMatch,
    next,
    end,
    cancelSearch,
    cancelConnecting,
    applyCameraMode,
    getSignaling,
    getSelfSessionId,
  } = useVideoChat({
    localStream: stream,
    filters,
    cameraMode,
  });

  // PIN accept connects directly (skips matchmaking). Make sure the chat phase
  // is mounted so the connecting UI is visible wherever the accept happened.
  const directConnect = (match: MatchResult) => {
    setPhase("chat");
    void connectToMatch(match);
  };

  const handleCameraModeChange = (m: CameraMode) => {
    setCameraMode(m);
    saveCameraMode(m);
    void applyCameraMode(m);
  };

  const startFlow = () => {
    haptic("medium");
    setPhase("permission");
  };
  const onGranted = (s: MediaStream) => {
    setStream(s);
    setPhase("setup");
  };

  const beginSearch = (f: GuestFilters) => {
    setPhase("chat");
    void startSearching(f);
  };

  const onStartSearching = (f: GuestFilters) => {
    saveFilters(f);
    setFilters(f);
    if (!hasAcknowledgedSafety()) {
      setShowSafety(true);
      // Stash filters for the safety-continue path.
      pendingFiltersRef.current = f;
      return;
    }
    beginSearch(f);
  };

  const onSafetyContinue = () => {
    acknowledgeSafety();
    setShowSafety(false);
    beginSearch(pendingFiltersRef.current ?? filters);
    pendingFiltersRef.current = null;
  };


  const backToSetup = () => {
    end();
    setPhase("setup");
  };

  const handlePostChatReport = async (reason: string, notes: string) => {
    const match = ctx.match;
    const sessionId = match?.matchId ?? "unknown";
    const reportedUserId = match?.peerId ?? "unknown";
    const result = await submitReport({
      sessionId,
      reporterUserId: "self",
      reportedUserId,
      reason,
      notes,
      metadata: filters as unknown as Record<string, unknown>,
    });
    logReport({
      id: `r_${Date.now()}`,
      createdAt: Date.now(),
      sessionId,
      reportedUserId,
      reason,
      notes,
      result,
    });
    incrementReportsSubmitted();
    toast.success(
      "Report submitted. Thanks for helping keep the community safe.",
    );
    setPostChatReport(false);
  };

  return (
    <PinProvider
      chatState={ctx.state}
      streamReady={!!stream}
      onDirectConnect={directConnect}
    >
    <div className="min-h-dvh bg-black text-white antialiased">
      {phase === "landing" && (
        <OnboardingBackdrop bgUrl={bgFor("landing")}>
          <Landing onStart={startFlow} />
        </OnboardingBackdrop>
      )}
      {phase === "permission" && (
        <OnboardingBackdrop bgUrl={bgFor("permission")}>
          <PermissionGate onGranted={onGranted} />
        </OnboardingBackdrop>
      )}
      {phase === "setup" && (
        <OnboardingBackdrop bgUrl={bgFor("setup")}>
          <FilterSetup
            initial={filters}
            cameraMode={cameraMode}
            onCameraModeChange={handleCameraModeChange}
            onStart={onStartSearching}
          />
          <WalletCorner />
        </OnboardingBackdrop>
      )}
      {phase === "chat" && (
        <ChatPhase
          ctx={ctx}
          filters={filters}
          onCancel={() => {
            cancelSearch();
            setPhase("setup");
          }}
          onCancelConnecting={cancelConnecting}
          onNext={next}
          onEnd={end}
          onRetry={() => void startSearching()}
          onAdjustFilters={backToSetup}
          onOpenPostReport={() => setPostChatReport(true)}
          onCameraModeChange={handleCameraModeChange}
          signaling={getSignaling()}
          selfId={getSelfSessionId()}
        />
      )}

      {showSafety && <SafetyReminder onContinue={onSafetyContinue} />}

      <ReportModal
        open={postChatReport}
        onClose={() => setPostChatReport(false)}
        onSubmit={handlePostChatReport}
      />

      <Toaster />
    </div>
    </PinProvider>
  );
}

/**
 * Full-bleed background image with a consistent dark overlay. Keyed by URL
 * so React cross-fades between the two onboarding backgrounds.
 */
function OnboardingBackdrop({
  bgUrl,
  children,
}: {
  bgUrl: string;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-black">
      <img
        key={bgUrl}
        src={bgUrl}
        alt=""
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full object-cover animate-fade-in"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0.55)_45%,rgba(0,0,0,0.9)_100%)]"
      />
      <div className="relative">{children}</div>
    </div>
  );
}

/**
 * Floating top-right controls for surfaces without their own header. PIN sits
 * immediately to the left of the coin balance, always one tap away.
 */
function WalletCorner() {
  return (
    <div className="pointer-events-none fixed right-4 top-[max(1rem,env(safe-area-inset-top))] z-30">
      <div className="pointer-events-auto flex items-center gap-2">
        <PinButton />
        <WalletBadge />
      </div>
    </div>
  );
}

function ChatPhase({
  ctx,
  filters,
  onCancel,
  onCancelConnecting,
  onNext,
  onEnd,
  onRetry,
  onAdjustFilters,
  onOpenPostReport,
  onCameraModeChange,
  signaling,
  selfId,
}: {
  ctx: ReturnType<typeof useVideoChat>["ctx"];
  filters: GuestFilters;
  onCancel: () => void;
  onCancelConnecting: () => void;
  onNext: () => void;
  onEnd: () => void;
  onRetry: () => void;
  onAdjustFilters: () => void;
  onOpenPostReport: () => void;
  onCameraModeChange: (m: CameraMode) => void;
  signaling: ReturnType<typeof useVideoChat>["getSignaling"] extends () => infer S ? S : null;
  selfId: string | null;
}) {
  if (ctx.state === "idle" || ctx.state === "searching") {
    return (
      <>
        <SearchingState
          filters={filters}
          localStream={ctx.localStream}
          state={ctx.state === "idle" ? "searching" : ctx.state}
          searchStartedAt={ctx.searchStartedAt}
          onCancel={onCancel}
          onRefresh={onRetry}
          onAdjustFilters={onAdjustFilters}
        />
        <WalletCorner />
      </>
    );
  }

  if (
    ctx.state === "matched" ||
    (ctx.state === "connecting" && !ctx.remoteStream)
  ) {
    return (
      <MatchedTransition
        match={ctx.match}
        connecting={ctx.state === "connecting"}
        slow={ctx.slowConnecting}
        searchStartedAt={ctx.searchStartedAt}
        onCancel={onCancelConnecting}
      />
    );
  }

  // NOTE: normal matchmaking/connection failures never reach this branch — they
  // recover automatically into searching. This screen is reserved for genuinely
  // unrecoverable problems (camera/mic unavailable, unsupported browser, or
  // matchmaking unreachable after repeated retries).
  if (ctx.state === "error") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <h2 className="text-2xl font-semibold text-white">
          We can't start your video right now
        </h2>
        <p className="max-w-sm text-white/70">
          {ctx.errorMessage ??
            "Check your camera and connection, then try again."}
        </p>
        <div className="flex gap-3">
          <GlassButton variant="secondary" onClick={onAdjustFilters}>
            Back
          </GlassButton>
          <GlassButton onClick={onRetry}>Try again</GlassButton>
        </div>
      </div>
    );
  }

  if (ctx.state === "ended") {
    return (
      <>
        <PostChatScreen
          lastMatch={ctx.match}
          onFindNew={onRetry}
          onAdjustFilters={onAdjustFilters}
          onReport={onOpenPostReport}
        />
        <WalletCorner />
      </>
    );
  }

  return (
    <VideoCallView
      ctx={ctx}
      filters={filters}
      onNext={onNext}
      onEnd={onEnd}
      onCameraModeChange={onCameraModeChange}
      signaling={signaling as ReturnType<ReturnType<typeof useVideoChat>["getSignaling"]>}
      selfId={selfId}
    />
  );
}

function Landing({ onStart }: { onStart: () => void }) {
  const [info, setInfo] = useState<InfoTopic | null>(null);

  return (
    <div className="relative flex min-h-dvh flex-col text-white">
      <div className="relative flex flex-1 flex-col justify-between px-6 pt-[max(3rem,env(safe-area-inset-top))] animate-float-up">
        <header className="flex items-center justify-between pt-6">
          <img
            src={vidmateLogo}
            alt="Vidmate"
            className="h-8 w-auto select-none"
            draggable={false}
          />
          <div className="flex items-center gap-2">
            <PinButton />
            <WalletBadge />
          </div>
        </header>

        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-white/60">
            Anonymous · 18+
          </p>
          <h1 className="mt-3 text-[2.75rem] font-semibold leading-[1.05] tracking-tight drop-shadow-[0_2px_20px_rgba(0,0,0,0.6)]">
            Meet amazing
            <br />
            people around
            <br />
            <span className="text-white/70">the world.</span>
          </h1>
          <p className="mt-5 max-w-xs text-[15px] leading-relaxed text-white/75 drop-shadow-[0_1px_8px_rgba(0,0,0,0.6)]">
            One tap. A real conversation with someone new — no accounts, no bs.
          </p>
        </div>

        <footer className="flex flex-col gap-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
          <GlassButton size="lg" className="w-full" onClick={onStart}>
            Start Chatting
          </GlassButton>
          <div className="flex justify-center gap-5 text-[13px] text-white/60">
            <button
              onClick={() => setInfo("safety")}
              className="transition-colors hover:text-white"
            >
              Safety
            </button>
            <span className="text-white/20">·</span>
            <button
              onClick={() => setInfo("rules")}
              className="transition-colors hover:text-white"
            >
              Community Rules
            </button>
            <span className="text-white/20">·</span>
            <button
              onClick={() => setInfo("privacy")}
              className="transition-colors hover:text-white"
            >
              Privacy
            </button>
          </div>
        </footer>
      </div>

      {info && <InfoSheet topic={info} onClose={() => setInfo(null)} />}
    </div>

  );
}
