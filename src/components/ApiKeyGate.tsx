import { useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, ExternalLink } from "lucide-react";

interface ApiKeyGateProps {
  onSaveKey: (key: string) => void;
}

export function ApiKeyGate({ onSaveKey }: ApiKeyGateProps) {
  const [value, setValue] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setValidationError("Please enter your Gemini API key.");
      return;
    }
    setValidationError(null);
    onSaveKey(trimmed);
  };

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 sm:p-6 text-[#F0F3F8]">
      <div className="w-full max-w-md rounded-[28px] liquid-glass p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <img
            src="/assets/aistudio/file_000000005c3c8211b29a482b44fe5cc5_9bf867b7.png"
            alt="P.I Logo"
            className="w-16 h-16 rounded-full object-cover ring-2 ring-emerald-400/40 shadow-lg"
          />
          <div>
            <h1 className="font-display text-2xl font-semibold text-white">
              P.I — Personal Intelligence
            </h1>
            <p className="mt-1 text-sm text-slate-300/85">
              Connect your own Gemini key to get started.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="gemini-api-key-input"
              className="text-xs font-medium text-slate-200 flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5 text-[var(--hud-accent-text)]" />
              <span>Enter your Gemini API key</span>
            </label>
            <div className="relative">
              <input
                id="gemini-api-key-input"
                type={showKey ? "text" : "password"}
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="Enter your Gemini API key"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                className="w-full min-h-[44px] pl-4 pr-12 py-2.5 rounded-2xl liquid-input text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--hud-accent-text)]"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? "Hide API key" : "Show API key"}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                {showKey ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>

            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-[var(--hud-accent-text)] hover:text-white underline decoration-white/25 underline-offset-2 transition-colors"
            >
              <span>Get a free key at aistudio.google.com/apikey</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>

          {validationError && (
            <p role="alert" className="text-xs text-rose-300">
              {validationError}
            </p>
          )}

          <button
            type="submit"
            className="w-full min-h-[44px] px-5 py-2.5 rounded-2xl liquid-glass-accent hover:brightness-110 text-sm font-semibold text-white transition-all cursor-pointer"
          >
            Save
          </button>
        </form>

        <p className="text-[11px] text-center text-slate-400 leading-relaxed">
          Your key is saved only on this device in your browser. It is never stored or logged on the server.
        </p>
      </div>
    </div>
  );
}
