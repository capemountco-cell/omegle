// Client-side video obfuscator. Reads a raw video track, draws heavily
// blurred + downscaled frames to an offscreen canvas, and exposes a new
// MediaStreamTrack via canvas.captureStream(). No AI segmentation — the
// entire frame is obscured, uniformly. Audio is untouched.
//
// Kept intentionally UI-free so it can be composed by services and swapped
// out later (e.g. WebGL shader, WASM pixelate, worker-based processor).

const TARGET_FPS = 24;
// Downscale factor before drawing back up — cheap pixelation effect that
// stacks with the CSS-style blur filter for a strong, consistent obscure.
const DOWNSCALE = 0.08;
const BLUR_PX = 22;

export interface PrivacyProcessorHandle {
  stream: MediaStream;
  stop: () => void;
}

export function createPrivacyProcessor(
  sourceTrack: MediaStreamTrack,
): PrivacyProcessorHandle {
  const settings = sourceTrack.getSettings();
  const width = settings.width ?? 640;
  const height = settings.height ?? 480;

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.srcObject = new MediaStream([sourceTrack]);
  void video.play().catch(() => {
    /* autoplay may reject in some browsers; frames still decode */
  });

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });

  // Small offscreen buffer for the downscale-then-upscale pixelation pass.
  const bufferW = Math.max(8, Math.round(width * DOWNSCALE));
  const bufferH = Math.max(8, Math.round(height * DOWNSCALE));
  const buffer = document.createElement("canvas");
  buffer.width = bufferW;
  buffer.height = bufferH;
  const bufferCtx = buffer.getContext("2d", { alpha: false });

  let raf = 0;
  let stopped = false;

  const draw = () => {
    if (stopped) return;
    if (ctx && bufferCtx && video.readyState >= 2) {
      // Downscale into tiny buffer.
      bufferCtx.imageSmoothingEnabled = true;
      bufferCtx.drawImage(video, 0, 0, bufferW, bufferH);
      // Upscale with smoothing + heavy blur for a soft, obscured look.
      ctx.imageSmoothingEnabled = true;
      ctx.filter = `blur(${BLUR_PX}px)`;
      ctx.drawImage(buffer, 0, 0, width, height);
    }
    raf = requestAnimationFrame(draw);
  };

  // Prime canvas so captureStream produces frames immediately.
  if (ctx) {
    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, width, height);
  }

  const stream = canvas.captureStream(TARGET_FPS);
  draw();

  return {
    stream,
    stop() {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    },
  };
}
