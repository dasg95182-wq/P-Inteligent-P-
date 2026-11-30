import { Power, Mic, Volume2, Loader2, PauseCircle } from "lucide-react";
import type { PeeStatus } from "../types/pee";

interface VoiceOrbProps {
  isOn: boolean;
  status: PeeStatus;
  voiceName: string;
  wakeLockActive: boolean;
  isListening: boolean;
  alwaysOnMic: boolean;
  unlimitedTalk: boolean;
  isLowPowerActive: boolean;
  batteryLevel: number | null;
  isCharging: boolean;
  voiceLockActive?: boolean;
  voiceNotice?: { kind: "verified" | "rejected"; text: string } | null;
  onTogglePower: () => void;
}

export function VoiceOrb({
  isOn,
  status,
  voiceName,
  wakeLockActive,
  isListening,
  alwaysOnMic,
  unlimitedTalk,
  isLowPowerActive,
  batteryLevel,
  isCharging,
  voiceLockActive = false,
  voiceNotice = null,
  onTogglePower,
}: VoiceOrbProps) {
  const isPaused = status === "paused";

  const statusLabel = (() => {
    if (isPaused) {
      return "Paused · Shush/Quiet detected — Say 'resume' or tap Resume";
    }
    if (!isOn || status === "off") {
      return alwaysOnMic && isListening
        ? voiceLockActive
          ? "Voice Lock Ready · Listening only for Goutam"
          : "Always-On Mic Listening · Call me P anytime"
        : "Standby · Tap button to turn P.I on";
    }
    if (status === "waking") return "Waking up · P is saying hi to Goutam";
    if (status === "speaking") return `Speaking · ${voiceName} male voice (say "shush" or "quiet" to stop)`;
    if (status === "thinking") return "Thinking · P is working on it";
    if (isListening || status === "listening") {
      if (voiceLockActive) {
        return "Fast Voice Lock · Listening for Goutam only";
      }
      return alwaysOnMic
        ? "Always-On Mic · Listening hands-free"
        : unlimitedTalk
        ? "Listening · Unlimited hands-free talk active"
        : "Listening · Call me P anytime";
    }
    return unlimitedTalk
      ? "Active · Unlimited talk ready"
      : "Active · Tap mic or type below";
  })();

  const isAnimating =
    !isPaused &&
    ((isOn && (status === "speaking" || status === "waking")) ||
      isListening ||
      status === "listening");

  return (
    <div className="flex flex-col items-center justify-center py-6 px-4 rounded-3xl bg-[var(--hud-surface)] border border-white/8 transition-colors duration-500">
      <div className="relative flex items-center justify-center my-2">
        {isAnimating && (
          <div
            aria-hidden="true"
            className="absolute inset-[-14px] rounded-full bg-[var(--hud-orb-glow)] animate-orb-breathe pointer-events-none"
          />
        )}

        <button
          type="button"
          onClick={onTogglePower}
          aria-pressed={isOn && !isPaused}
          aria-label={isPaused ? "Resume P.I" : isOn ? "Turn P.I off" : "Turn P.I on"}
          className={`relative z-10 flex flex-col items-center justify-center w-36 h-36 rounded-full transition-all duration-200 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-accent-text)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--hud-surface)] active:scale-[0.97] ${
            isPaused
              ? "bg-amber-500/20 text-amber-200 border border-amber-400/50 hover:bg-amber-500/30"
              : isOn
              ? "bg-[var(--hud-accent)] text-white shadow-lg border border-[var(--hud-border-accent)] hover:bg-[var(--hud-accent-hover)]"
              : "bg-[var(--hud-surface-alt)] text-slate-200 border border-white/12 hover:brightness-110 hover:border-white/20"
          }`}
        >
          {isPaused ? (
            <PauseCircle className="w-8 h-8 mb-1.5" />
          ) : status === "thinking" || status === "waking" ? (
            <Loader2 className="w-8 h-8 mb-1.5 animate-spin" />
          ) : status === "speaking" ? (
            <Volume2 className="w-8 h-8 mb-1.5" />
          ) : isListening ? (
            <Mic className="w-8 h-8 mb-1.5" />
          ) : (
            <Power className="w-8 h-8 mb-1.5" />
          )}
          <span className="font-display text-base font-semibold tracking-tight whitespace-nowrap">
            {isPaused ? "Resume" : isOn ? "Turn Off" : "Turn On"}
          </span>
        </button>
      </div>

      {!isPaused && (status === "speaking" || isListening) && (
        <div
          aria-hidden="true"
          className="flex items-center justify-center gap-1.5 h-5 mt-3"
        >
          {[0, 1, 2, 3, 4].map((bar) => (
            <span
              key={bar}
              className="w-1 h-4 rounded-full bg-[var(--hud-accent-text)] animate-voice-bar"
              style={{ animationDelay: `${bar * 110}ms` }}
            />
          ))}
        </div>
      )}

      <p className="mt-4 text-xs text-slate-300 text-center tracking-wide">
        {statusLabel}
      </p>

      {voiceNotice && (
        <p
          className={`mt-2 px-3 py-1 rounded-lg text-[11px] font-medium border ${
            voiceNotice.kind === "verified"
              ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-200"
              : "bg-amber-500/15 border-amber-400/35 text-amber-200"
          }`}
        >
          {voiceNotice.text}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-400">
        <span>Male voice: {voiceName}</span>
        <span aria-hidden="true">·</span>
        <span>{wakeLockActive ? "Background lock active" : "Background ready"}</span>
        {voiceLockActive && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-sky-300">Voice Lock (Goutam only)</span>
          </>
        )}
        {isPaused && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300">Paused (Shush/Quiet)</span>
          </>
        )}
        {alwaysOnMic && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-300">Always-on mic</span>
          </>
        )}
        {unlimitedTalk && (
          <>
            <span aria-hidden="true">·</span>
            <span>Unlimited talk</span>
          </>
        )}
        {isLowPowerActive && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300">Low-power polling (15s)</span>
          </>
        )}
        {batteryLevel !== null && (
          <>
            <span aria-hidden="true">·</span>
            <span className={batteryLevel < 15 && !isCharging ? "text-rose-300" : ""}>
              Battery {batteryLevel}%{isCharging ? " ⚡" : ""}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
