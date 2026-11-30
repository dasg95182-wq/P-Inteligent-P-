import { useEffect, useRef, useState } from "react";
import { ShieldCheck, Mic, Trash2, CheckCircle2, AlertTriangle } from "lucide-react";
import { HUD_PALETTE_META } from "../utils/hudTheme";
import {
  compareVoiceprints,
  mergeVoiceFingerprints,
  recordVoiceSampleForEnrollment,
} from "../utils/voicePrint";
import type {
  HudPaletteMode,
  HudPalettePhase,
  LowPowerMode,
  MaleVoiceName,
  PeeSettings,
  PeeStatus,
  VoiceLockStrictness,
} from "../types/pee";

interface SettingsViewProps {
  settings: PeeSettings;
  hudPhase: HudPalettePhase;
  status: PeeStatus;
  elevenLabsAvailable: boolean;
  isLowPowerActive: boolean;
  batteryLevel: number | null;
  isCharging: boolean;
  onUpdateSettings: (patch: Partial<PeeSettings>) => Promise<void>;
  onAnnounceIncomingMessage: (payload: {
    sender: string;
    appName: string;
    preview?: string;
  }) => Promise<void>;
  onTestLowBatteryAlert: () => Promise<void>;
}

const MALE_VOICES: { id: MaleVoiceName; label: string }[] = [
  { id: "Fenrir", label: "Fenrir · Warm" },
  { id: "Puck", label: "Puck · Playful" },
  { id: "Charon", label: "Charon · Deep" },
];

function getBanterDescriptor(intensity: number): {
  tier: string;
  description: string;
} {
  if (intensity < 20) {
    return {
      tier: "Chill",
      description: "Warm, calm, and supportive — minimal teasing and no arguments.",
    };
  }
  if (intensity < 45) {
    return {
      tier: "Light",
      description: "Mostly agreeable with occasional light-hearted jokes.",
    };
  }
  if (intensity < 75) {
    return {
      tier: "Playful",
      description: "Regular best-friend teasing and fun mini-arguments on everyday opinions.",
    };
  }
  return {
    tier: "Spicy",
    description: "Frequent bold comebacks and spirited playful debates on almost any hot take.",
  };
}

export function SettingsView({
  settings,
  hudPhase,
  status,
  elevenLabsAvailable,
  isLowPowerActive,
  batteryLevel,
  isCharging,
  onUpdateSettings,
  onAnnounceIncomingMessage,
  onTestLowBatteryAlert,
}: SettingsViewProps) {
  const initialIntensity =
    typeof settings.banterIntensity === "number"
      ? settings.banterIntensity
      : settings.banterLevel === "chill"
      ? 25
      : 70;

  const [sliderValue, setSliderValue] = useState<number>(initialIntensity);
  const [testSender, setTestSender] = useState("");
  const [testApp, setTestApp] = useState("WhatsApp");
  const [voicePhase, setVoicePhase] = useState<"idle" | "enrolling" | "testing">("idle");
  const [voiceProgress, setVoiceProgress] = useState(0);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [voiceFeedback, setVoiceFeedback] = useState<{
    kind: "ok" | "warn";
    text: string;
  } | null>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    const next =
      typeof settings.banterIntensity === "number"
        ? settings.banterIntensity
        : settings.banterLevel === "chill"
        ? 25
        : 70;
    setSliderValue(next);
  }, [settings.banterIntensity, settings.banterLevel]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  const commitBanterIntensity = (nextValue: number) => {
    const clamped = Math.round(Math.min(100, Math.max(0, nextValue)));
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    void onUpdateSettings({
      banterIntensity: clamped,
      banterLevel: clamped >= 45 ? "playful" : "chill",
    });
  };

  const handleSliderChange = (nextValue: number) => {
    const clamped = Math.round(Math.min(100, Math.max(0, nextValue)));
    setSliderValue(clamped);
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      void onUpdateSettings({
        banterIntensity: clamped,
        banterLevel: clamped >= 45 ? "playful" : "chill",
      });
    }, 180);
  };

  const banterInfo = getBanterDescriptor(sliderValue);

  const handleEnrollVoice = async () => {
    if (voicePhase !== "idle") return;
    setVoiceFeedback(null);
    setVoicePhase("enrolling");
    setVoiceProgress(0);
    setVoiceLevel(0);
    try {
      const fp = await recordVoiceSampleForEnrollment(3000, (pct, level) => {
        setVoiceProgress(pct);
        setVoiceLevel(level);
      });
      const nextProfile = mergeVoiceFingerprints(settings.voiceProfile, fp);
      await onUpdateSettings({
        voiceProfile: nextProfile,
        voiceLockEnabled: true,
      });
      setVoiceFeedback({
        kind: "ok",
        text:
          settings.language === "hi"
            ? `गौतम की आवाज़ सेव हो गई (${nextProfile.sampleCount} सैंपल · ${Math.round(nextProfile.pitchHz || 0)} Hz) — अब P.I सिर्फ आपकी आवाज़ तेजी से पहचानेगा!`
            : `Goutam's voiceprint saved (${nextProfile.sampleCount} samples) — Voice Lock active for fast recognition!`,
      });
    } catch (err) {
      setVoiceFeedback({
        kind: "warn",
        text:
          err instanceof Error
            ? err.message
            : "Could not enroll voice sample. Check mic permissions.",
      });
    } finally {
      setVoicePhase("idle");
      setVoiceProgress(0);
      setVoiceLevel(0);
    }
  };

  const handleTestVoiceMatch = async () => {
    if (voicePhase !== "idle" || !settings.voiceProfile) return;
    setVoiceFeedback(null);
    setVoicePhase("testing");
    setVoiceProgress(0);
    setVoiceLevel(0);
    try {
      const fp = await recordVoiceSampleForEnrollment(2400, (pct, level) => {
        setVoiceProgress(pct);
        setVoiceLevel(level);
      });
      const result = compareVoiceprints(
        fp,
        settings.voiceProfile,
        settings.voiceLockStrictness || "balanced"
      );
      const pct = Math.round(result.score * 100);
      setVoiceFeedback({
        kind: result.isMatch ? "ok" : "warn",
        text: result.isMatch
          ? `Goutam Verified · ${pct}% match (Threshold ${Math.round(result.threshold * 100)}%)`
          : `Different voice detected · ${pct}% match (Threshold ${Math.round(result.threshold * 100)}%) — Ignored`,
      });
    } catch (err) {
      setVoiceFeedback({
        kind: "warn",
        text:
          err instanceof Error
            ? err.message
            : "Could not test voice recognition.",
      });
    } finally {
      setVoicePhase("idle");
      setVoiceProgress(0);
      setVoiceLevel(0);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-2xl font-semibold text-white">
          P.I Settings
        </h2>
        <p className="text-sm text-slate-400 max-w-2xl">
          Tune P.I's male voice, language, banter intensity, HUD time-of-day colors, and incoming message alerts for Goutam.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="p-5 rounded-2xl bg-[var(--hud-surface)] border border-white/8 space-y-5 transition-colors duration-500">
          <div>
            <h3 className="text-base font-semibold text-white">
              Personality & Banter
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Control how often and how boldly P engages in playful arguments.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[var(--hud-bg)] border border-white/8 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="banter-intensity-slider"
                className="text-sm font-medium text-white"
              >
                Banter Intensity
              </label>
              <span className="px-2.5 py-1 rounded-lg bg-[var(--hud-surface-alt)] border border-[var(--hud-border-accent)] text-xs font-medium text-[var(--hud-accent-text)] font-mono-tabular">
                {banterInfo.tier} · {sliderValue}%
              </span>
            </div>

            <input
              id="banter-intensity-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              value={sliderValue}
              aria-label="Banter Intensity"
              onChange={(e) => handleSliderChange(Number(e.target.value))}
              onPointerUp={(e) =>
                commitBanterIntensity(Number((e.target as HTMLInputElement).value))
              }
              onKeyUp={(e) =>
                commitBanterIntensity(Number((e.target as HTMLInputElement).value))
              }
              className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-[var(--hud-surface-alt)] accent-[var(--hud-accent)]"
            />

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <button
                type="button"
                onClick={() => {
                  setSliderValue(15);
                  commitBanterIntensity(15);
                }}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Chill (15%)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSliderValue(65);
                  commitBanterIntensity(65);
                }}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Playful (65%)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSliderValue(95);
                  commitBanterIntensity(95);
                }}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Spicy (95%)
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed pt-1 border-t border-white/6">
              {banterInfo.description}
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/6">
            <div>
              <p className="text-sm font-medium text-white">Language</p>
              <p className="text-xs text-slate-400">
                P.I's spoken & chat language
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6 shrink-0">
              {(
                [
                  { id: "hi", label: "हिंदी" },
                  { id: "en", label: "English" },
                ] as const
              ).map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => onUpdateSettings({ language: lang.id })}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    settings.language === lang.id
                      ? "bg-[var(--hud-accent)] text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/6">
            <div>
              <p className="text-sm font-medium text-white">Voice Tone</p>
              <p className="text-xs text-slate-400">
                Auto adapts to playful or serious context
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6 shrink-0">
              {(
                [
                  { id: "auto", label: "Auto" },
                  { id: "playful", label: "Playful" },
                  { id: "serious", label: "Serious" },
                ] as const
              ).map((tone) => (
                <button
                  key={tone.id}
                  type="button"
                  onClick={() => onUpdateSettings({ voiceEmotion: tone.id })}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    settings.voiceEmotion === tone.id
                      ? "bg-[var(--hud-accent)] text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {tone.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="p-5 rounded-2xl bg-[var(--hud-surface)] border border-white/8 space-y-4 transition-colors duration-500">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[var(--hud-accent-text)] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-white">
                  Voice Lock · Sirf Meri Awaj
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Fast acoustic voiceprint lock so P.I quickly recognizes only Goutam&apos;s voice and ignores others.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6 shrink-0">
              {(
                [
                  { val: true, label: "On" },
                  { val: false, label: "Off" },
                ] as const
              ).map((item) => (
                <button
                  key={String(item.val)}
                  type="button"
                  onClick={() => {
                    if (item.val && !settings.voiceProfile) {
                      void handleEnrollVoice();
                      return;
                    }
                    void onUpdateSettings({ voiceLockEnabled: item.val });
                  }}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    Boolean(settings.voiceLockEnabled) === item.val
                      ? "bg-[var(--hud-accent)] text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--hud-bg)] border border-white/8 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-300 font-medium">
                {settings.voiceProfile
                  ? `Goutam Voiceprint Ready (${settings.voiceProfile.sampleCount} ${
                      settings.voiceProfile.sampleCount === 1 ? "sample" : "samples"
                    })`
                  : "Not enrolled yet"}
              </span>
              {settings.voiceProfile && settings.voiceProfile.pitchHz > 0 && (
                <span className="font-mono-tabular text-[11px] text-slate-400">
                  ~{Math.round(settings.voiceProfile.pitchHz)} Hz
                </span>
              )}
            </div>

            {voicePhase !== "idle" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[var(--hud-accent-text)]">
                  <span>
                    {voicePhase === "enrolling"
                      ? 'Speak naturally: "Hey P, main Gautam bol raha hoon..."'
                      : "Listening for test voice match..."}
                  </span>
                  <span className="font-mono-tabular">{voiceProgress}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[var(--hud-accent)] transition-all duration-75"
                    style={{ width: `${Math.max(6, voiceProgress)}%` }}
                  />
                </div>
                <div className="h-1 w-full rounded-full bg-white/5 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-75"
                    style={{ width: `${Math.round(voiceLevel * 100)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={voicePhase !== "idle"}
                onClick={() => void handleEnrollVoice()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[var(--hud-accent)] hover:bg-[var(--hud-accent-hover)] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>
                  {settings.voiceProfile ? "Add Sample (3s)" : "Enroll My Voice (3s)"}
                </span>
              </button>

              {settings.voiceProfile && (
                <>
                  <button
                    type="button"
                    disabled={voicePhase !== "idle"}
                    onClick={() => void handleTestVoiceMatch()}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--hud-surface-alt)] hover:brightness-110 border border-white/10 text-xs font-medium text-white transition-all cursor-pointer disabled:opacity-50"
                  >
                    Test Match
                  </button>
                  <button
                    type="button"
                    disabled={voicePhase !== "idle"}
                    onClick={() => {
                      setVoiceFeedback(null);
                      void onUpdateSettings({
                        voiceProfile: null,
                        voiceLockEnabled: false,
                      });
                    }}
                    aria-label="Reset voiceprint"
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[var(--hud-surface-alt)] hover:bg-rose-500/20 border border-white/10 text-xs text-slate-300 hover:text-rose-200 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                </>
              )}
            </div>

            {voiceFeedback && (
              <div
                className={`p-2.5 rounded-lg border text-xs flex items-start gap-2 ${
                  voiceFeedback.kind === "ok"
                    ? "bg-emerald-500/12 border-emerald-500/30 text-emerald-200"
                    : "bg-amber-500/12 border-amber-500/30 text-amber-200"
                }`}
              >
                {voiceFeedback.kind === "ok" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{voiceFeedback.text}</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/6">
            <div>
              <p className="text-sm font-medium text-white">Recognition Speed & Lock</p>
              <p className="text-xs text-slate-400">
                Fast triggers quicker; Strict blocks similar voices
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6 shrink-0">
              {(
                [
                  { id: "fast", label: "Fast" },
                  { id: "balanced", label: "Balanced" },
                  { id: "strict", label: "Strict" },
                ] as { id: VoiceLockStrictness; label: string }[]
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdateSettings({ voiceLockStrictness: mode.id })}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    (settings.voiceLockStrictness || "balanced") === mode.id
                      ? "bg-[var(--hud-accent)] text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="p-5 rounded-2xl bg-[var(--hud-surface)] border border-white/8 space-y-5 transition-colors duration-500">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="text-base font-semibold text-white">
                Male Voice
              </span>
              <span>
                {settings.ttsProvider === "elevenlabs" && elevenLabsAvailable
                  ? "ElevenLabs v2"
                  : "Gemini Flash TTS"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6">
              {MALE_VOICES.map((voice) => (
                <button
                  key={voice.id}
                  type="button"
                  onClick={() => onUpdateSettings({ voiceName: voice.id })}
                  className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                    settings.voiceName === voice.id
                      ? "bg-[var(--hud-accent)] text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {voice.label}
                </button>
              ))}
            </div>
            {elevenLabsAvailable && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-400">Voice Engine</span>
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6">
                  {(
                    [
                      { id: "gemini", label: "Gemini TTS" },
                      { id: "elevenlabs", label: "ElevenLabs" },
                    ] as const
                  ).map((prov) => (
                    <button
                      key={prov.id}
                      type="button"
                      onClick={() => onUpdateSettings({ ttsProvider: prov.id })}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        settings.ttsProvider === prov.id
                          ? "bg-[var(--hud-accent)] text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {prov.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-white/6 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">HUD Palette</p>
                <p className="text-xs text-slate-400 truncate">
                  {settings.hudPaletteMode === "auto"
                    ? `Auto (time-based) · Currently ${HUD_PALETTE_META[hudPhase].label} (${HUD_PALETTE_META[hudPhase].tone})`
                    : `Manual · ${HUD_PALETTE_META[hudPhase].label} (${HUD_PALETTE_META[hudPhase].tone})`}
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-[var(--hud-bg)] border border-white/10 text-[11px] font-medium text-[var(--hud-accent-text)] shrink-0">
                {settings.hudPaletteMode === "auto" ? "Auto" : "Manual"}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="HUD Palette"
              className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6"
            >
              {(
                [
                  { id: "auto", label: "Auto", swatch: "linear-gradient(135deg, #F59E0B, #EA580C, #0891B2)" },
                  { id: "morning", label: "Morning", swatch: HUD_PALETTE_META.morning.accentHex },
                  { id: "sunset", label: "Sunset", swatch: HUD_PALETTE_META.sunset.accentHex },
                  { id: "night", label: "Night", swatch: HUD_PALETTE_META.night.accentHex },
                  { id: "fixed", label: "Classic", swatch: HUD_PALETTE_META.fixed.accentHex },
                ] as { id: HudPaletteMode; label: string; swatch: string }[]
              ).map((opt) => {
                const isSelected = settings.hudPaletteMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => onUpdateSettings({ hudPaletteMode: opt.id })}
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? "bg-[var(--hud-accent)] text-white"
                        : "text-slate-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full border border-white/30 shrink-0"
                      style={{ background: opt.swatch }}
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-white/6 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-white">
                  Incoming Msg Sender Alert
                </p>
                <p className="text-xs text-slate-400">
                  P tells you out loud who sent a new message while talking
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6 shrink-0">
                {(
                  [
                    { val: true, label: "On" },
                    { val: false, label: "Off" },
                  ] as const
                ).map((item) => (
                  <button
                    key={String(item.val)}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ announceIncomingMsgs: item.val })
                    }
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      settings.announceIncomingMsgs === item.val
                        ? "bg-[var(--hud-accent)] text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/6">
              <div>
                <p className="text-sm font-medium text-white">
                  Auto-Reply Incoming Msgs
                </p>
                <p className="text-xs text-slate-400">
                  Automatically draft & queue a reply when a message arrives
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6 shrink-0">
                {(
                  [
                    { val: true, label: "On" },
                    { val: false, label: "Off" },
                  ] as const
                ).map((item) => (
                  <button
                    key={String(item.val)}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ autoReplyEnabled: item.val })
                    }
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      Boolean(settings.autoReplyEnabled) === item.val
                        ? "bg-[var(--hud-accent)] text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={testSender}
                onChange={(e) => setTestSender(e.target.value)}
                placeholder="Sender name (e.g. Rahul)"
                className="flex-1 min-w-[140px] min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--hud-bg)] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--hud-accent-text)]"
              />
              <select
                value={testApp}
                onChange={(e) => setTestApp(e.target.value)}
                aria-label="Incoming message app"
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[var(--hud-bg)] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-[var(--hud-accent-text)]"
              >
                <option value="WhatsApp">WhatsApp</option>
                <option value="Messages">SMS</option>
                <option value="Instagram">Instagram</option>
                <option value="Gmail">Gmail</option>
              </select>
              <button
                type="button"
                disabled={status === "thinking"}
                onClick={() => {
                  const sender = testSender.trim() || "Rahul";
                  setTestSender("");
                  void onAnnounceIncomingMessage({
                    sender,
                    appName: testApp,
                  });
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--hud-surface-alt)] hover:brightness-110 border border-white/10 text-xs font-medium text-white transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                Test Alert
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-white/6 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-white">
                  Always-On Microphone
                </p>
                <p className="text-xs text-slate-400">
                  Keep mic permanently active for instant voice commands like &quot;P, scan QR&quot;
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6 shrink-0">
                {(
                  [
                    { val: true, label: "On" },
                    { val: false, label: "Off" },
                  ] as const
                ).map((item) => {
                  const alwaysOnEnabled = settings.alwaysOnMic ?? true;
                  return (
                    <button
                      key={String(item.val)}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          alwaysOnMic: item.val,
                        })
                      }
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        alwaysOnEnabled === item.val
                          ? "bg-[var(--hud-accent)] text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/6">
              <div>
                <p className="text-sm font-medium text-white">
                  Unlimited Talking Time
                </p>
                <p className="text-xs text-slate-400">
                  Auto-resume hands-free listening after every reply with no session limit
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6 shrink-0">
                {(
                  [
                    { val: true, label: "On" },
                    { val: false, label: "Off" },
                  ] as const
                ).map((item) => {
                  const unlimitedEnabled =
                    settings.unlimitedTalk ?? settings.continuousListen ?? true;
                  return (
                    <button
                      key={String(item.val)}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          unlimitedTalk: item.val,
                          continuousListen: item.val,
                        })
                      }
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        unlimitedEnabled === item.val
                          ? "bg-[var(--hud-accent)] text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/6">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">
                  Low-Power Mode
                </p>
                <p className="text-xs text-slate-400">
                  {isLowPowerActive
                    ? "Active · Polling slowed to 15s (HUD & clock throttled)"
                    : "Normal · Polls every 2.5s; auto-enables on <=20% battery"}
                  {batteryLevel !== null
                    ? ` · Battery ${batteryLevel}%${isCharging ? " (Charging)" : ""}`
                    : ""}
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--hud-bg)] border border-white/6 shrink-0 self-start sm:self-auto">
                {(
                  [
                    { id: "auto", label: "Auto" },
                    { id: "on", label: "On" },
                    { id: "off", label: "Off" },
                  ] as { id: LowPowerMode; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ lowPowerMode: opt.id })}
                    className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      (settings.lowPowerMode || "auto") === opt.id
                        ? "bg-[var(--hud-accent)] text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-400">
                P alerts Goutam out loud whenever battery drops below 15%.
              </span>
              <button
                type="button"
                disabled={status === "thinking"}
                onClick={() => void onTestLowBatteryAlert()}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[var(--hud-surface-alt)] hover:brightness-110 border border-white/10 text-xs font-medium text-white transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                Test &lt;15% Alert
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
