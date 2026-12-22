import { useState, type FormEvent } from "react";
import {
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
  User,
  UserPlus,
} from "lucide-react";
import { EdgeRgbVisualizer } from "./EdgeRgbVisualizer";

export interface AuthUser {
  id: string;
  username: string;
  hasApiKey: boolean;
  maskedApiKey: string;
}

interface AuthScreenProps {
  legacyMemoryAvailable: boolean;
  hasUsers: boolean;
  onAuthenticated: (payload: {
    token: string;
    user: AuthUser;
    claimedLegacyMemory?: boolean;
  }) => void;
}

export function AuthScreen({
  legacyMemoryAvailable,
  hasUsers,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "signup">(
    legacyMemoryAvailable || !hasUsers ? "signup" : "login"
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [claimLegacyMemory, setClaimLegacyMemory] = useState(legacyMemoryAvailable && !hasUsers);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isSignup = mode === "signup";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedUser = username.trim();
    const trimmedKey = apiKey.trim();

    if (trimmedUser.length < 2) {
      setErrorMsg("Please enter a username (at least 2 characters).");
      return;
    }
    if (!password) {
      setErrorMsg("Please enter a password.");
      return;
    }
    if (isSignup && trimmedKey.length < 10) {
      setErrorMsg("Please enter your Gemini API key.");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const endpoint = isSignup ? "/api/auth/signup" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isSignup
            ? {
                username: trimmedUser,
                password,
                apiKey: trimmedKey,
                claimLegacyMemory: legacyMemoryAvailable && !hasUsers && claimLegacyMemory,
              }
            : { username: trimmedUser, password }
        ),
      });

      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AuthUser;
        claimedLegacyMemory?: boolean;
        error?: string;
      };

      if (!res.ok || !data.token || !data.user) {
        setErrorMsg(
          data.error ||
            (isSignup ? "Could not create your account. Please try again." : "Invalid username or password.")
        );
        return;
      }

      setPassword("");
      setApiKey("");
      onAuthenticated({
        token: data.token,
        user: data.user,
        claimedLegacyMemory: Boolean(data.claimedLegacyMemory),
      });
    } catch {
      setErrorMsg("Could not reach the server. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-dvh flex items-center justify-center p-4 sm:p-6 text-[#F0F3F8] overflow-hidden">
      <EdgeRgbVisualizer isOn={false} status="idle" isLowPowerActive={false} />

      <div className="relative z-10 w-full max-w-md rounded-[28px] liquid-glass p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <img
            src="/assets/aistudio/file_00000000aee88208983f1987ed72d2d0_a0d1ed67.png"
            alt="Philos Logo"
            className="w-16 h-16 rounded-2xl object-cover ring-1 ring-white/20 shadow-lg"
          />
          <div>
            <h1 className="font-display text-2xl font-semibold text-white">
              Philos — Private Account
            </h1>
            <p className="mt-1 text-sm text-slate-300/85">
              Every user has private memory and uses their own Gemini key.
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Account mode"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl liquid-glass-subtle"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            onClick={() => {
              setMode("login");
              setErrorMsg(null);
            }}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              mode === "login"
                ? "liquid-glass-accent text-white"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Log in</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            onClick={() => {
              setMode("signup");
              setErrorMsg(null);
            }}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              mode === "signup"
                ? "liquid-glass-accent text-white"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Sign up</span>
          </button>
        </div>

        {isSignup && legacyMemoryAvailable && !hasUsers && (
          <div className="p-3.5 rounded-2xl liquid-glass-subtle border border-emerald-400/30 space-y-2.5 text-left">
            <p className="text-xs text-emerald-200 leading-relaxed flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
              <span>
                Create your own username and password first to attach your existing saved Philos memory to your private account. Every new user after you starts with completely empty memory.
              </span>
            </p>
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={claimLegacyMemory}
                onChange={(e) => setClaimLegacyMemory(e.target.checked)}
                className="rounded border-white/30 bg-white/10 accent-emerald-500"
              />
              <span>Move existing saved memory into this account</span>
            </label>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Field 1: Username */}
          <div className="space-y-1.5">
            <label
              htmlFor="auth-username-input"
              className="text-xs font-medium text-slate-200 flex items-center gap-1.5"
            >
              <User className="w-3.5 h-3.5 text-[var(--hud-accent-text)]" />
              <span>Username</span>
            </label>
            <input
              id="auth-username-input"
              type="text"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Pick any username"
              autoComplete="username"
              spellCheck={false}
              autoFocus
              className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl liquid-input text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--hud-accent-text)]"
            />
          </div>

          {/* Field 2: Password */}
          <div className="space-y-1.5">
            <label
              htmlFor="auth-password-input"
              className="text-xs font-medium text-slate-200 flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5 text-[var(--hud-accent-text)]" />
              <span>Password</span>
            </label>
            <div className="relative">
              <input
                id="auth-password-input"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={isSignup ? "Pick any password" : "Enter your password"}
                autoComplete={isSignup ? "new-password" : "current-password"}
                className="w-full min-h-[44px] pl-4 pr-12 py-2.5 rounded-2xl liquid-input text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--hud-accent-text)]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Field 3 (sign-up only): Gemini API key */}
          {isSignup && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-apikey-input"
                className="text-xs font-medium text-slate-200 flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5 text-[var(--hud-accent-text)]" />
                <span>Gemini API key</span>
              </label>
              <div className="relative">
                <input
                  id="auth-apikey-input"
                  type={showApiKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(e) => {
                    setApiKey(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Enter your Gemini API key"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-h-[44px] pl-4 pr-12 py-2.5 rounded-2xl liquid-input text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--hud-accent-text)]"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((prev) => !prev)}
                  aria-label={showApiKey ? "Hide API key" : "Show API key"}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-300/85 leading-relaxed">
                Get a free key from{" "}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-[var(--hud-accent-text)] hover:text-white underline decoration-white/25 underline-offset-2 transition-colors"
                >
                  <span>Google AI Studio</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                </a>
                . Your key is used only for your own account.
              </p>
            </div>
          )}

          {isSignup && (
            <p className="text-xs text-amber-200/90 leading-relaxed">
              There is no password reset, so remember your username and password.
            </p>
          )}

          {errorMsg && (
            <p role="alert" className="text-xs text-rose-300 leading-relaxed">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] px-5 py-2.5 rounded-2xl liquid-glass-accent hover:brightness-110 text-sm font-semibold text-white transition-all cursor-pointer disabled:opacity-60"
          >
            {submitting
              ? isSignup
                ? "Creating account..."
                : "Logging in..."
              : isSignup
                ? "Create account"
                : "Log in"}
          </button>
        </form>
      </div>
    </div>
  );
}
