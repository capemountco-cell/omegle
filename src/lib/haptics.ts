// Subtle haptic feedback via the Vibration API.
// No-op on unsupported platforms (iOS Safari, desktop) — never throws.
export type HapticIntensity = "light" | "medium" | "heavy";

const PATTERNS: Record<HapticIntensity, number | number[]> = {
  light: 10,
  medium: 18,
  heavy: [12, 40, 20],
};

export function haptic(intensity: HapticIntensity = "light") {
  if (typeof navigator === "undefined") return;
  const v = (navigator as Navigator & { vibrate?: (p: number | number[]) => boolean }).vibrate;
  if (typeof v !== "function") return;
  try {
    v.call(navigator, PATTERNS[intensity]);
  } catch {
    /* ignore */
  }
}
