import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { GuestFilters } from "@/lib/guestSession";
import { getGuestSessionId } from "@/lib/guestSession";
import { submitReport } from "@/lib/safetyService";
import { logReport } from "@/lib/reportService";
import { LocalPreview } from "./LocalPreview";
import { BottomControls } from "./BottomControls";
import { ReportModal } from "./ReportModal";

interface Props {
  filters: GuestFilters;
  localStream: MediaStream | null;
  onNext: () => void;
  onEnd: () => void;
}

const COUNTRIES = ["US", "GB", "DE", "FR", "BR", "IN", "JP", "KR", "MX"];
const AGES: GuestFilters["ageRange"][] = ["18-24", "25-34", "35-44", "45+"];
const INTERESTS_POOL = [
  "Music",
  "Gaming",
  "Travel",
  "Anime",
  "Fitness",
  "Movies",
  "Art",
];

function mockMatch(filters: GuestFilters) {
  const country =
    filters.country !== "all"
      ? filters.country
      : COUNTRIES[Math.floor(Math.random() * COUNTRIES.length)];
  const age = AGES[Math.floor(Math.random() * AGES.length)];
  const shared = filters.interests.filter(() => Math.random() > 0.5).slice(0, 3);
  const extra = INTERESTS_POOL[Math.floor(Math.random() * INTERESTS_POOL.length)];
  return {
    id: `peer_${Math.random().toString(36).slice(2, 8)}`,
    country,
    age,
    interests: shared.length ? shared : [extra],
  };
}

export function VideoCallView({ filters, localStream, onNext, onEnd }: Props) {
  const [peer, setPeer] = useState(() => mockMatch(filters));
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const sessionId = useMemo(() => getGuestSessionId(), []);

  const toggleMute = () => {
    if (!localStream) return;
    const next = !muted;
    localStream.getAudioTracks().forEach((t) => (t.enabled = !next));
    setMuted(next);
  };
  const toggleCamera = () => {
    if (!localStream) return;
    const next = !cameraOff;
    localStream.getVideoTracks().forEach((t) => (t.enabled = !next));
    setCameraOff(next);
  };

  const nextPeer = () => {
    setPeer(mockMatch(filters));
    onNext();
  };

  const handleReport = async (reason: string, notes: string) => {
    const result = await submitReport({
      sessionId,
      reporterUserId: sessionId,
      reportedUserId: peer.id,
      reason,
      notes,
      metadata: { country: peer.country, age: peer.age },
    });
    logReport({
      id: `r_${Date.now()}`,
      createdAt: Date.now(),
      sessionId,
      reportedUserId: peer.id,
      reason,
      notes,
      result,
    });
    toast.success("Report submitted. Thanks for helping keep the community safe.");
    setReportOpen(false);
    onEnd();
  };

  return (
    <div className="relative min-h-screen bg-black text-white">
      {/* Remote (mock) */}
      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-neutral-900 via-neutral-950 to-black">
        <div className="text-center opacity-40">
          <div className="text-6xl">👤</div>
          <p className="mt-2 text-sm">Remote video</p>
        </div>
      </div>

      {/* Metadata */}
      <div className="absolute left-4 right-4 top-[max(1rem,env(safe-area-inset-top))] z-10">
        <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-white/10 bg-black/50 px-4 py-2 text-sm backdrop-blur-xl">
          <span className="font-medium">{peer.country}</span>
          <span className="text-white/40">·</span>
          <span className="text-white/70">{peer.age}</span>
          {peer.interests.length > 0 && (
            <>
              <span className="text-white/40">·</span>
              <span className="text-white/70">{peer.interests.join(", ")}</span>
            </>
          )}
        </div>
      </div>

      {/* Local preview */}
      <div className="absolute right-4 top-[max(4rem,calc(env(safe-area-inset-top)+3rem))] z-10 h-40 w-28 overflow-hidden rounded-2xl border border-white/20 bg-black shadow-2xl">
        {cameraOff ? (
          <div className="flex h-full w-full items-center justify-center text-2xl">
            🎥
          </div>
        ) : (
          <LocalPreview stream={localStream} className="h-full w-full" />
        )}
      </div>

      <BottomControls
        muted={muted}
        cameraOff={cameraOff}
        onToggleMute={toggleMute}
        onToggleCamera={toggleCamera}
        onNext={nextPeer}
        onReport={() => setReportOpen(true)}
        onEnd={onEnd}
      />

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        onSubmit={handleReport}
      />
    </div>
  );
}
