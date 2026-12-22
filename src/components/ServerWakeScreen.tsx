import { RefreshCw, WifiOff, Clock } from "lucide-react";
import { EdgeRgbVisualizer } from "./EdgeRgbVisualizer";

export type ServerWakeState = "waking" | "timeout" | "offline";

interface ServerWakeScreenProps {
  state: ServerWakeState;
  onRetry: () => void;
}

export function ServerWakeScreen({ state, onRetry }: ServerWakeScreenProps) {
  const isWaking = state === "waking";
  const isTimeout = state === "timeout";
  const isOffline = state === "offline";

  return (
    <div
      role="status"
      aria-live="polite"
      className="relative min-h-dvh flex items-center justify-center p-6 text-[#F0F3F8] overflow-hidden"
    >
      <EdgeRgbVisualizer isOn={false} status="idle" isLowPowerActive={false} />

      <div className="relative z-10 w-full max-w-sm rounded-[28px] liquid-glass px-6 py-9 sm:px-8 sm:py-10 flex flex-col items-center text-center space-y-6">
        <div className="relative flex items-center justify-center w-28 h-28">
          <div
            aria-hidden="true"
            className={`absolute inset-0 rounded-full blur-md ${
              isWaking
                ? "pi-wake-ring bg-gradient-to-tr from-emerald-400/45 via-teal-400/35 to-sky-400/45"
                : isOffline
                  ? "bg-amber-400/18"
                  : "bg-sky-400/18"
            }`}
          />
          <div
            aria-hidden="true"
            className={`relative rounded-[26%] p-1 ${
              isWaking
                ? "bg-gradient-to-tr from-emerald-400/50 via-teal-300/40 to-sky-400/50 animate-orb-breathe"
                : "bg-white/10"
            }`}
          >
            <img
              src="/assets/aistudio/file_00000000aee88208983f1987ed72d2d0_a0d1ed67.png"
              alt="Philos Logo"
              className="w-20 h-20 rounded-[22%] object-cover ring-1 ring-white/20 shadow-lg"
            />
          </div>
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl font-semibold text-white tracking-tight">
            Philos
          </h1>

          {isWaking && (
            <p className="text-sm text-slate-200/90 leading-relaxed">
              Philos is waking up, please wait about a minute.
            </p>
          )}

          {isTimeout && (
            <div className="space-y-1.5">
              <p className="inline-flex items-center justify-center gap-1.5 text-sm font-medium text-sky-200">
                <Clock className="w-4 h-4 shrink-0" />
                <span>Taking longer than usual. Please refresh the page.</span>
              </p>
            </div>
          )}

          {isOffline && (
            <div className="space-y-1.5">
              <p className="inline-flex items-center justify-center gap-1.5 text-sm font-medium text-amber-200">
                <WifiOff className="w-4 h-4 shrink-0" />
                <span>No internet connection, please check and try again.</span>
              </p>
            </div>
          )}
        </div>

        {(isTimeout || isOffline) && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 rounded-2xl liquid-glass-accent hover:brightness-110 text-sm font-semibold text-white transition-all cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 shrink-0" />
            <span>Retry</span>
          </button>
        )}
      </div>
    </div>
  );
}
