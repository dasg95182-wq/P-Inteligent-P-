import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Brain,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MessageSquareOff,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Trophy,
  User,
} from "lucide-react";
import { MemoryVault } from "./MemoryVault";
import { PhoneAppsHub } from "./PhoneAppsHub";
import { CricketRulesHub } from "./CricketRulesHub";
import { AndroidSetupGuide } from "./AndroidSetupGuide";
import { HUD_PALETTE_META } from "../utils/hudTheme";
import type {
  CustomCricketRule,
  HudPaletteMode,
  HudPalettePhase,
  LowPowerMode,
  MaleVoiceName,
  MemoryCategory,
  MemoryItem,
  PeeSettings,
  PeeStatus,
  PhoneAction,
  UserIdentityPhoto,
} from "../types/pee";

export type SettingsSection = "general" | "memory" | "apps" | "cricket" | "android";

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
  username: string;
  hasApiKey: boolean;
  maskedApiKey: string;
  onUpdateApiKey: (nextKey: string) => Promise<{ ok: boolean; error?: string }>;
  onClearMemory: () => Promise<void>;
  onLogout: () => Promise<void>;
  onResetChat: () => Promise<void>;
  onClose: () => void;
  memories: MemoryItem[];
  onAddMemory: (fact: string, category: MemoryCategory | "auto") => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  userPhoto: UserIdentityPhoto | null;
  onSaveUserPhoto: (file: File, name?: string) => Promise<void>;
  onDeleteUserPhoto: () => Promise<void>;
  actionLogs: PhoneAction[];
  onTriggerApp: (payload: {
    appName: string;
    actionType: PhoneAction["actionType"];
    targetQuery?: string;
    messageText?: string;
    summary: string;
  }) => Promise<void>;
  customCricketRules: CustomCricketRule[];
  onAddCustomCricketRule: (payload: {
    title: string;
    category: string;
    details: string;
  }) => Promise<void>;
  onDeleteCustomCricketRule: (id: string) => Promise<void>;
  onPlayVoice: (text: string) => void;
  onAskPi: (prompt: string) => void;
}

const SETTINGS_SECTIONS: { id: SettingsSection; label: string; icon: typeof SlidersHorizontal }[] = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "memory", label: "Memory", icon: Brain },
  { id: "apps", label: "Apps", icon: Smartphone },
  { id: "cricket", label: "Cricket", icon: Trophy },
  { id: "android", label: "Android", icon: ShieldCheck },
];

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
  username,
  hasApiKey,
  maskedApiKey,
  onUpdateApiKey,
  onClearMemory,
  onLogout,
  onResetChat,
  onClose,
  memories,
  onAddMemory,
  onDeleteMemory,
  userPhoto,
  onSaveUserPhoto,
  onDeleteUserPhoto,
  actionLogs,
  onTriggerApp,
  customCricketRules,
  onAddCustomCricketRule,
  onDeleteCustomCricketRule,
  onPlayVoice,
  onAskPi,
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>("general");
  const [chatClearedNotice, setChatClearedNotice] = useState(false);
  const initialIntensity =
    typeof settings.banterIntensity === "number"
      ? settings.banterIntensity
      : settings.banterLevel === "chill"
      ? 25
      : 70;

  const [sliderValue, setSliderValue] = useState<number>(initialIntensity);
  const [testSender, setTestSender] = useState("");
  const [testApp, setTestApp] = useState("WhatsApp");
  const [isUpdatingKey, setIsUpdatingKey] = useState(false);
  const [draftApiKey, setDraftApiKey] = useState("");
  const [showDraftApiKey, setShowDraftApiKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keyUpdatedNotice, setKeyUpdatedNotice] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearingMemory, setClearingMemory] = useState(false);
  const [clearDoneNotice, setClearDoneNotice] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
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

  return (
    <div className="min-h-dvh bg-black text-zinc-100">
      <div className="sticky top-0 z-20 bg-black border-b border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-3 py-1.5 rounded-full bg-[#171717] hover:bg-[#222222] border border-white/10 text-sm font-medium text-white inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <h2 className="font-display text-base font-semibold text-white truncate">
            Settings
          </h2>

          <button
            type="button"
            onClick={() => {
              void onResetChat().then(() => {
                setChatClearedNotice(true);
                window.setTimeout(() => setChatClearedNotice(false), 2500);
              });
            }}
            className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#171717] hover:bg-[#222222] border border-white/10 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquareOff className="w-3.5 h-3.5" />
            <span>{chatClearedNotice ? "Cleared" : "Clear Chat"}</span>
          </button>
        </div>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 pb-3 flex items-center gap-1.5 overflow-x-auto">
          {SETTINGS_SECTIONS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? "bg-[#10b981] text-black font-semibold"
                    : "bg-[#171717] text-zinc-300 hover:text-white border border-white/10"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 pb-12 space-y-6">
        {section === "memory" && (
          <MemoryVault
            memories={memories}
            onAddMemory={onAddMemory}
            onDeleteMemory={onDeleteMemory}
            userPhoto={userPhoto}
            onSaveUserPhoto={onSaveUserPhoto}
            onDeleteUserPhoto={onDeleteUserPhoto}
          />
        )}

        {section === "apps" && (
          <PhoneAppsHub
            actionLogs={actionLogs}
            onTriggerApp={onTriggerApp}
          />
        )}

        {section === "cricket" && (
          <CricketRulesHub
            language={settings.language}
            customRules={customCricketRules}
            onAddCustomRule={onAddCustomCricketRule}
            onDeleteCustomRule={onDeleteCustomCricketRule}
            onPlayVoice={onPlayVoice}
            onAskPi={(prompt) => {
              onAskPi(prompt);
              onClose();
            }}
          />
        )}

        {section === "android" && <AndroidSetupGuide />}

        {section === "general" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <section className="p-5 rounded-[26px] liquid-glass space-y-5 transition-colors duration-500">
          <div>
            <h3 className="text-base font-semibold text-white">
              Personality & Banter
            </h3>
            <p className="text-xs text-slate-300/80 mt-0.5">
              Control how often and how boldly P engages in playful arguments.
            </p>
          </div>

          <div className="p-4 rounded-2xl liquid-glass-subtle space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="banter-intensity-slider"
                className="text-sm font-medium text-white"
              >
                Banter Intensity
              </label>
              <span className="px-2.5 py-1 rounded-xl liquid-glass-btn border-[var(--hud-border-accent)] text-xs font-medium text-[var(--hud-accent-text)] font-mono-tabular">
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
              className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-white/15 accent-[var(--hud-accent)]"
            />

            <div className="flex items-center justify-between text-[11px] text-slate-300/80">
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

            <p className="text-xs text-slate-200 leading-relaxed pt-2 liquid-line-t">
              {banterInfo.description}
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 liquid-line-t">
            <div>
              <p className="text-sm font-medium text-white">Language</p>
              <p className="text-xs text-slate-300/80">
                P.I's spoken & chat language
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-2xl liquid-glass-subtle shrink-0">
              {(
                [
                  { id: "hi", label: "हिंदी" },
                  { id: "or", label: "ଓଡ଼ିଆ" },
                  { id: "en", label: "English" },
                ] as const
              ).map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => onUpdateSettings({ language: lang.id })}
                  className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                    settings.language === lang.id
                      ? "liquid-glass-accent text-white"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 liquid-line-t">
            <div>
              <p className="text-sm font-medium text-white">Voice Tone</p>
              <p className="text-xs text-slate-300/80">
                Auto adapts to playful or serious context
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-2xl liquid-glass-subtle shrink-0">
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
                  className={`min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    settings.voiceEmotion === tone.id
                      ? "liquid-glass-accent text-white"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {tone.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="p-5 rounded-[26px] liquid-glass space-y-5 transition-colors duration-500">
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
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl liquid-glass-subtle">
              {MALE_VOICES.map((voice) => (
                <button
                  key={voice.id}
                  type="button"
                  onClick={() => onUpdateSettings({ voiceName: voice.id })}
                  className={`min-h-[40px] px-2 py-1.5 rounded-xl text-xs font-medium transition-all whitespace-nowrap truncate cursor-pointer ${
                    settings.voiceName === voice.id
                      ? "liquid-glass-accent text-white"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {voice.label}
                </button>
              ))}
            </div>
            {elevenLabsAvailable && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-300/80">Voice Engine</span>
                <div className="flex items-center gap-1 p-1 rounded-2xl liquid-glass-subtle">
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
                      className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                        settings.ttsProvider === prov.id
                          ? "liquid-glass-accent text-white"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      {prov.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pt-3 liquid-line-t space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">HUD Palette</p>
                <p className="text-xs text-slate-300/80 truncate">
                  {settings.hudPaletteMode === "auto"
                    ? `Auto (time-based) · Currently ${HUD_PALETTE_META[hudPhase].label} (${HUD_PALETTE_META[hudPhase].tone})`
                    : `Manual · ${HUD_PALETTE_META[hudPhase].label} (${HUD_PALETTE_META[hudPhase].tone})`}
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-xl liquid-glass-subtle text-[11px] font-medium text-[var(--hud-accent-text)] shrink-0">
                {settings.hudPaletteMode === "auto" ? "Auto" : "Manual"}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="HUD Palette"
              className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 p-1 rounded-2xl liquid-glass-subtle"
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
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? "liquid-glass-accent text-white"
                        : "text-slate-300 hover:text-white hover:bg-white/6"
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

          <div className="pt-3 liquid-line-t space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-white">
                  Incoming Msg Sender Alert
                </p>
                <p className="text-xs text-slate-300/80">
                  P tells you out loud who sent a new message while talking
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-2xl liquid-glass-subtle shrink-0">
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
                    className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                      settings.announceIncomingMsgs === item.val
                        ? "liquid-glass-accent text-white"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-3 liquid-line-t">
              <div>
                <p className="text-sm font-medium text-white">
                  Auto-Reply Incoming Msgs
                </p>
                <p className="text-xs text-slate-300/80">
                  Automatically draft & queue a reply when a message arrives
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-2xl liquid-glass-subtle shrink-0">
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
                    className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                      Boolean(settings.autoReplyEnabled) === item.val
                        ? "liquid-glass-accent text-white"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                value={testSender}
                onChange={(e) => setTestSender(e.target.value)}
                placeholder="Sender name (e.g. Rahul)"
                className="flex-1 min-w-[140px] min-h-[38px] px-3 py-1.5 rounded-2xl liquid-input text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--hud-accent-text)]"
              />
              <select
                value={testApp}
                onChange={(e) => setTestApp(e.target.value)}
                aria-label="Incoming message app"
                className="min-h-[38px] px-2.5 py-1.5 rounded-2xl liquid-input text-xs text-slate-100 focus:outline-none focus:border-[var(--hud-accent-text)]"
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
                className="min-h-[38px] px-3.5 py-1.5 rounded-2xl liquid-glass-btn text-xs font-medium text-white transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                Test Alert
              </button>
            </div>
          </div>

          <div className="pt-3 liquid-line-t space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-white">
                  Wake-Word Standby (&quot;P&quot;)
                </p>
                <p className="text-xs text-slate-300/80">
                  Wait quietly for &quot;P&quot; when App is On; mic turns on only after saying &quot;P&quot;
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-2xl liquid-glass-subtle shrink-0">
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
                      className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                        alwaysOnEnabled === item.val
                          ? "liquid-glass-accent text-white"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-3 liquid-line-t">
              <div>
                <p className="text-sm font-medium text-white">
                  Unlimited Talking Time
                </p>
                <p className="text-xs text-slate-300/80">
                  Auto-resume hands-free listening after every reply with no session limit
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-2xl liquid-glass-subtle shrink-0">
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
                      className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                        unlimitedEnabled === item.val
                          ? "liquid-glass-accent text-white"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 liquid-line-t">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">
                  Low-Power Mode
                </p>
                <p className="text-xs text-slate-300/80">
                  {isLowPowerActive
                    ? "Active · Polling slowed to 15s (HUD & clock throttled)"
                    : "Normal · Polls every 2.5s; auto-enables on <=20% battery"}
                  {batteryLevel !== null
                    ? ` · Battery ${batteryLevel}%${isCharging ? " (Charging)" : ""}`
                    : ""}
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-2xl liquid-glass-subtle shrink-0 self-start sm:self-auto">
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
                    className={`min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                      (settings.lowPowerMode || "auto") === opt.id
                        ? "liquid-glass-accent text-white"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-300/80">
                P alerts you out loud whenever battery drops below 15%.
              </span>
              <button
                type="button"
                disabled={status === "thinking"}
                onClick={() => void onTestLowBatteryAlert()}
                className="min-h-[36px] px-3.5 py-1.5 rounded-2xl liquid-glass-btn text-xs font-medium text-white transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                Test &lt;15% Alert
              </button>
            </div>

            <div className="pt-3 liquid-line-t space-y-3">
              {/* Per-user encrypted Gemini API Key management */}
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[var(--hud-accent-text)] shrink-0" />
                    <span>Gemini API Key</span>
                  </p>
                  <p className="text-xs text-slate-300/80 font-mono-tabular truncate">
                    {keyUpdatedNotice
                      ? `Updated (${maskedApiKey})`
                      : hasApiKey && maskedApiKey
                        ? maskedApiKey
                        : "No key saved — please add your key"}
                  </p>
                </div>
                {!isUpdatingKey && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftApiKey("");
                      setKeyError(null);
                      setKeyUpdatedNotice(false);
                      setShowDraftApiKey(false);
                      setIsUpdatingKey(true);
                    }}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-2xl liquid-glass-btn text-xs font-medium text-white hover:border-white/35 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Update API key
                  </button>
                )}
              </div>

              {isUpdatingKey && (
                <div className="p-3.5 rounded-2xl liquid-glass-subtle space-y-2.5">
                  <div className="relative">
                    <input
                      type={showDraftApiKey ? "text" : "password"}
                      value={draftApiKey}
                      onChange={(e) => {
                        setDraftApiKey(e.target.value);
                        if (keyError) setKeyError(null);
                      }}
                      placeholder="Enter your new Gemini API key"
                      aria-label="Enter your new Gemini API key"
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full min-h-[42px] pl-3.5 pr-11 py-2 rounded-2xl liquid-input text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--hud-accent-text)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDraftApiKey((prev) => !prev)}
                      aria-label={showDraftApiKey ? "Hide API key" : "Show API key"}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {showDraftApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-300/80 leading-relaxed">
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
                    . Your key is stored encrypted on the server and used only for your account.
                  </p>

                  {keyError && (
                    <p role="alert" className="text-xs text-rose-300">
                      {keyError}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savingKey}
                      onClick={() => {
                        setIsUpdatingKey(false);
                        setDraftApiKey("");
                        setKeyError(null);
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl liquid-glass-btn text-xs text-slate-200 cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingKey}
                      onClick={() => {
                        const trimmed = draftApiKey.trim();
                        if (trimmed.length < 10) {
                          setKeyError("Please enter a valid Gemini API key.");
                          return;
                        }
                        setSavingKey(true);
                        void onUpdateApiKey(trimmed)
                          .then((res) => {
                            if (res.ok) {
                              setDraftApiKey("");
                              setKeyError(null);
                              setIsUpdatingKey(false);
                              setKeyUpdatedNotice(true);
                            } else {
                              setKeyError(res.error || "Could not update API key.");
                            }
                          })
                          .finally(() => setSavingKey(false));
                      }}
                      className="min-h-[36px] px-4 py-1.5 rounded-xl liquid-glass-accent hover:brightness-110 text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                    >
                      {savingKey ? "Saving..." : "Save key"}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2 liquid-line-t">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[var(--hud-accent-text)] shrink-0" />
                    <span>Account &amp; Privacy</span>
                  </p>
                  <p className="text-xs text-slate-300/80 truncate">
                    Signed in as <span className="font-semibold text-white">{username}</span> · Memory is private to this account.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={() => {
                    setLoggingOut(true);
                    void onLogout().finally(() => setLoggingOut(false));
                  }}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-2xl liquid-glass-btn text-xs font-medium text-white hover:border-white/35 inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{loggingOut ? "Logging out..." : "Log out"}</span>
                </button>
              </div>

              {!confirmClear ? (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-300/80">
                    {clearDoneNotice
                      ? "Your personal memory has been cleared."
                      : "Delete only your own saved memories, chat, photo, and custom rules."}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setClearDoneNotice(false);
                      setConfirmClear(true);
                    }}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-2xl liquid-glass-btn border-rose-400/35 text-xs font-medium text-rose-200 hover:text-rose-100 inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear my memory</span>
                  </button>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl liquid-glass-subtle border border-rose-400/35 space-y-2.5">
                  <p className="text-xs text-rose-100 leading-relaxed">
                    Delete all of <strong>{username}</strong>&apos;s saved memories, chat history, actions, photo, and custom cricket rules? Other accounts are not affected.
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={clearingMemory}
                      onClick={() => setConfirmClear(false)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl liquid-glass-btn text-xs text-slate-200 cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={clearingMemory}
                      onClick={() => {
                        setClearingMemory(true);
                        void onClearMemory()
                          .then(() => {
                            setConfirmClear(false);
                            setClearDoneNotice(true);
                          })
                          .finally(() => setClearingMemory(false));
                      }}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{clearingMemory ? "Clearing..." : "Confirm clear"}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
        )}
      </div>
    </div>
  );
}
