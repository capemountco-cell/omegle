// Composes a raw camera MediaStream + selected CameraMode into an
// outgoing MediaStream that can be sent to the peer AND used for local
// preview. This is the single place where mode -> stream is decided.
//
// - open:    outgoing = raw stream (unchanged tracks)
// - privacy: outgoing = processed video track (blurred) + raw audio
// - off:     outgoing = raw audio only (no video track)
//
// The raw stream is owned by the caller and NOT mutated (video tracks
// keep flowing so we can switch modes cheaply).
import type { CameraMode } from "@/lib/cameraMode";
import { createPrivacyProcessor } from "./privacyVideoProcessor";

export interface OutgoingStreamHandle {
  stream: MediaStream;
  /** The single video track (if any) currently being sent. */
  videoTrack: MediaStreamTrack | null;
  /** Release processor/canvas resources. Does NOT stop raw tracks. */
  cleanup: () => void;
}

export function buildOutgoingStream(
  raw: MediaStream,
  mode: CameraMode,
): OutgoingStreamHandle {
  const audioTracks = raw.getAudioTracks();
  const rawVideo = raw.getVideoTracks()[0] ?? null;

  if (mode === "off" || !rawVideo) {
    const stream = new MediaStream(audioTracks);
    return { stream, videoTrack: null, cleanup: () => {} };
  }

  if (mode === "privacy") {
    const proc = createPrivacyProcessor(rawVideo);
    const videoTrack = proc.stream.getVideoTracks()[0] ?? null;
    const stream = new MediaStream([
      ...(videoTrack ? [videoTrack] : []),
      ...audioTracks,
    ]);
    return {
      stream,
      videoTrack,
      cleanup: () => proc.stop(),
    };
  }

  // open
  const stream = new MediaStream([rawVideo, ...audioTracks]);
  return { stream, videoTrack: rawVideo, cleanup: () => {} };
}
