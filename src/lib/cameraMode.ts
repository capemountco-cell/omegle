// Camera visibility mode preference. Persisted locally; no network calls.
export type CameraMode = "open" | "privacy" | "off";

const KEY = "guest.cameraMode.v1";

export const CAMERA_MODE_COPY: Record<
  CameraMode,
  { label: string; description: string }
> = {
  open: {
    label: "Open Camera",
    description: "People can see you clearly.",
  },
  privacy: {
    label: "Privacy Mode",
    description: "Your camera stays live, but your image is obscured.",
  },
  off: {
    label: "Camera Off",
    description: "Join with audio only.",
  },
};

/** Load saved mode. First-time users default to Privacy Mode. */
export function loadCameraMode(): CameraMode {
  if (typeof window === "undefined") return "privacy";
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === "open" || raw === "privacy" || raw === "off") return raw;
  } catch {
    /* ignore */
  }
  return "privacy";
}

export function saveCameraMode(mode: CameraMode) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, mode);
  } catch {
    /* ignore */
  }
}
