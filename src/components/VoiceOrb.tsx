import { Power, Mic, Volume2, Loader2, PauseCircle } from "lucide-react";
import type { PeeStatus } from "../types/pee";

interface VoiceOrbProps {
  isOn: boolean;
  isMicOpen: boolean;
  status: PeeStatus;
  voiceName: string;
  wakeLockActive: boolean;
  isListening: boolean;
  isLowPowerActive: boolean;
  isSlowNetwork?: boolean;
  activeTtsEngine?: "gemini" | "device_tts" | "elevenlabs";
  heardHint?: string | null;
  batteryLevel: number | null;
  isCharging: boolean;
  onTogglePower: () => void;
}

export function VoiceOrb({
  isOn,
  isMicOpen,
  status,
  voiceName,
  wakeLockActive,
  isListening,
  isLowPowerActive,
  isSlowNetwork = false,
  activeTtsEngine = "gemini",
  heardHint = null,
  batteryLevel,
  isCharging,
  onTogglePower,
}: VoiceOrbProps) {
  const isPaused = status === "paused";

  const statusLabel = (() => {
    if (!isOn || status === "off") {
      return "App & Mic Off · Tap Turn On to start both";
    }
    if (isPaused || !isMicOpen) {
      return isListening
        ? 'App & Mic On · Shuru karne ke liye "P mic on kar" bolein'
        : 'App On · Starting mic — say "P mic on kar" to activate P';
    }
    if (status === "speaking") {
      return activeTtsEngine === "device_tts"
        ? 'Speaking · Phone TTS voice (Interrupt anytime or say "mute")'
        : `Speaking · ${voiceName} Gemini voice (Interrupt anytime or say "mute")`;
    }
    if (status === "thinking") {
      return "Thinking · P is answering...";
    }
    return 'P Active · Boliye (mute karne ke liye "mute" bolein)';
  })();

  const isAnimating =
    isOn &&
    !isPaused &&
    (status === "speaking" || isMicOpen || (isListening && status === "listening"));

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
          aria-pressed={isOn}
          aria-label={isOn ? "Turn App off" : "Turn App on"}
          className={`relative z-10 flex flex-col items-center justify-center w-36 h-36 rounded-full transition-all duration-200 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-accent-text)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--hud-surface)] active:scale-[0.97] ${
            isOn
              ? isMicOpen
                ? "bg-[var(--hud-accent)] text-white shadow-lg border border-[var(--hud-border-accent)] hover:bg-[var(--hud-accent-hover)]"
                : "bg-[var(--hud-accent)]/75 text-white shadow-md border border-[var(--hud-border-accent)] hover:bg-[var(--hud-accent)]"
              : "bg-[var(--hud-surface-alt)] text-slate-200 border border-white/12 hover:brightness-110 hover:border-white/20"
          }`}
        >
          {isPaused ? (
            <PauseCircle className="w-8 h-8 mb-1.5" />
          ) : status === "thinking" || status === "waking" ? (
            <Loader2 className="w-8 h-8 mb-1.5 animate-spin" />
          ) : status === "speaking" ? (
            <Volume2 className="w-8 h-8 mb-1.5" />
          ) : isOn && (isMicOpen || isListening) ? (
            <Mic className="w-8 h-8 mb-1.5" />
          ) : (
            <Power className="w-8 h-8 mb-1.5" />
          )}
          <span className="font-display text-base font-semibold tracking-tight whitespace-nowrap">
            {isOn ? "Turn Off" : "Turn On"}
          </span>
        </button>
      </div>

      {isOn && (status === "speaking" || isMicOpen) && (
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

      {isOn && heardHint && (
        <p className="mt-1.5 text-[11px] text-[var(--hud-accent-text)] text-center max-w-xs truncate">
          {heardHint}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-400">
        <span>
          {activeTtsEngine === "device_tts"
            ? "Phone TTS (Gemini quota fallback)"
            : `Gemini TTS · ${voiceName}`}
        </span>
        <span aria-hidden="true">·</span>
        <span>{wakeLockActive ? "Background lock active" : "Background ready"}</span>
        {isOn && (
          <>
            <span aria-hidden="true">·</span>
            <span className={isMicOpen ? "text-emerald-300" : "text-sky-300"}>
              {isMicOpen ? 'P Active (Say "mute")' : 'Mic On · Say "P mic on kar"'}
            </span>
          </>
        )}
        {isSlowNetwork && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-sky-300">Lite network mode</span>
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
