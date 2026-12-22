import type { HudPaletteMode, HudPalettePhase } from "../types/pee";

export interface HudPaletteMeta {
  label: string;
  tone: string;
  bgHex: string;
  surfaceHex: string;
  borderHex: string;
  accentHex: string;
  textAccentHex: string;
}

export const HUD_PALETTE_META: Record<HudPalettePhase, HudPaletteMeta> = {
  morning: {
    label: "Morning",
    tone: "Warm gold",
    bgHex: "#000000",
    surfaceHex: "#111111",
    borderHex: "#F59E0B",
    accentHex: "#D97706",
    textAccentHex: "#FBBF24",
  },
  day: {
    label: "Philos Green",
    tone: "Emerald",
    bgHex: "#000000",
    surfaceHex: "#111111",
    borderHex: "#10B981",
    accentHex: "#10B981",
    textAccentHex: "#34D399",
  },
  sunset: {
    label: "Sunset",
    tone: "Warm amber",
    bgHex: "#000000",
    surfaceHex: "#111111",
    borderHex: "#EA580C",
    accentHex: "#EA580C",
    textAccentHex: "#FB923C",
  },
  night: {
    label: "Night",
    tone: "Emerald",
    bgHex: "#000000",
    surfaceHex: "#111111",
    borderHex: "#10B981",
    accentHex: "#10B981",
    textAccentHex: "#34D399",
  },
  fixed: {
    label: "Classic",
    tone: "Philos green",
    bgHex: "#000000",
    surfaceHex: "#111111",
    borderHex: "#10B981",
    accentHex: "#10B981",
    textAccentHex: "#34D399",
  },
};

export function resolveHudPalettePhase(
  mode: HudPaletteMode = "auto",
  now: Date = new Date(),
  timeZone?: string
): HudPalettePhase {
  if (mode !== "auto") {
    return mode;
  }

  let hour = now.getHours();
  let minute = now.getMinutes();
  try {
    const tz = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const hPart = Number(parts.find((p) => p.type === "hour")?.value);
    const mPart = Number(parts.find((p) => p.type === "minute")?.value);
    if (Number.isFinite(hPart)) hour = hPart % 24;
    if (Number.isFinite(mPart)) minute = mPart;
  } catch {
    // Fallback to local runtime clock
  }

  const totalMinutes = hour * 60 + minute;
  // Morning: 05:00 - 11:59
  if (totalMinutes >= 5 * 60 && totalMinutes < 12 * 60) {
    return "morning";
  }
  // Daytime: 12:00 - 16:59
  if (totalMinutes >= 12 * 60 && totalMinutes < 17 * 60) {
    return "day";
  }
  // Sunset: 17:00 - 20:29
  if (totalMinutes >= 17 * 60 && totalMinutes < 20 * 60 + 30) {
    return "sunset";
  }
  // Night: 20:30 - 04:59
  return "night";
}
