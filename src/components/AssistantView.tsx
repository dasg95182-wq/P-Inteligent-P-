import { memo, useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import {
  Send,
  Volume2,
  BookmarkCheck,
  ExternalLink,
  Smartphone,
  Monitor,
  MonitorOff,
  ImagePlus,
  X,
  CalendarPlus,
  MessageSquare,
  Reply,
  AlarmClock,
  BookmarkPlus,
  Music,
  PhoneCall,
  MapPin,
  Zap,
  QrCode,
  BellPlus,
  CalendarClock,
  Sparkles,
  FileText,
  Globe,
  Shield,
} from "lucide-react";
import { VoiceOrb } from "./VoiceOrb";
import { HUD_PALETTE_META } from "../utils/hudTheme";
import type {
  ChatMessage,
  HudPalettePhase,
  PeeSettings,
  PeeStatus,
  SuggestedAction,
  SuggestedActionKind,
  VoiceEmotion,
} from "../types/pee";

interface AssistantViewProps {
  isOn: boolean;
  isMicOpen: boolean;
  status: PeeStatus;
  messages: ChatMessage[];
  streamingMessage: ChatMessage | null;
  settings: PeeSettings;
  hudPhase: HudPalettePhase;
  wakeLockActive: boolean;
  isListening: boolean;
  isLowPowerActive: boolean;
  isSlowNetwork?: boolean;
  activeTtsEngine?: "gemini" | "device_tts" | "elevenlabs";
  heardHint?: string | null;
  batteryLevel: number | null;
  isCharging: boolean;
  errorMsg: string | null;
  screenMode: "off" | "live" | "hud";
  screenStream: MediaStream | null;
  screenVideoRef: RefObject<HTMLVideoElement | null>;
  uploadedScreen: {
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null;
  onTogglePower: () => void;
  onSendMessage: (text: string) => Promise<void>;
  onReplayVoice: (text: string, emotion?: VoiceEmotion) => void;
  onToggleScreenShare: () => Promise<void>;
  onSelectScreenImage: (file: File) => void;
  onClearUploadedScreen: () => void;
  onUpdateSettings: (patch: Partial<PeeSettings>) => Promise<void>;
  onOpenQrScanner: () => void;
  attachedDocument?: { name: string; text: string } | null;
  attachedWebpageUrl?: string | null;
  onSelectDocumentFile?: (file: File) => void;
  onSetAttachedWebpageUrl?: (url: string | null) => void;
  onClearAttachedExternal?: () => void;
}

const QUICK_PROMPTS_HI = [
  "P, मेरी स्क्रीन देख के अभी का टाइम, दिन, तारीख, महीना और साल बताओ",
  "P, मेरी बाइक की चाबी स्टडी टेबल पर है, याद रखना",
  "Spotify खोलो और चिल गाने चलाओ",
  "चाय बनाम कॉफी पर मुझसे मज़ेदार बहस करो",
];

const QUICK_PROMPTS_EN = [
  "P, check my screen and tell me the time, date, weekday, month and year",
  "Remember my bike keys are on the study desk",
  "Open Spotify and play lo-fi beats",
  "Argue with me about pineapple on pizza",
];

const QUICK_PROMPTS_OR = [
  "P, ମୋ ସ୍କ୍ରିନ୍ ଦେଖି ଏବେର ସମୟ, ଦିନ, ତାରିଖ, ମାସ ଏବଂ ବର୍ଷ କୁହ",
  "P, ମୋ ବାଇକ୍ ଚାବି ଷ୍ଟଡି ଟେବୁଲରେ ଅଛି, ମନେ ରଖ",
  "Spotify ଖୋଲ ଆଉ ଚିଲ୍ ଗୀତ ବଜାଅ",
  "ଚା ବନାମ କଫି ଉପରେ ମୋ ସହିତ ମଜାଳିଆ ଯୁକ୍ତି କର",
];

function getActionIcon(kind: SuggestedActionKind) {
  switch (kind) {
    case "schedule_meeting":
      return CalendarPlus;
    case "send_message":
      return MessageSquare;
    case "auto_reply":
      return Reply;
    case "set_alarm":
      return AlarmClock;
    case "save_memory":
      return BookmarkPlus;
    case "play_media":
      return Music;
    case "call":
      return PhoneCall;
    case "open_maps":
      return MapPin;
    case "scan_qr":
      return QrCode;
  }
}

function deriveFallbackSuggestedActions(
  messages: ChatMessage[],
  language: "hi" | "en" | "or"
): SuggestedAction[] {
  const isHindi = language === "hi";
  const isOdia = language === "or";
  const lastThree = messages.slice(-3);
  const combined = lastThree.map((m) => m.text).join(" ");
  const lastPee = [...messages].reverse().find((m) => m.role === "pee");
  const sender = lastPee?.incomingNotification?.sender;
  const appName = lastPee?.incomingNotification?.appName || "WhatsApp";

  const results: SuggestedAction[] = [];
  const seen = new Set<SuggestedActionKind>();
  const add = (item: SuggestedAction) => {
    if (seen.has(item.kind) || results.length >= 4) return;
    seen.add(item.kind);
    results.push(item);
  };

  if (sender || /राहुल|rahul|अमन|aman|प्रिया|priya|whatsapp|मैसेज|message|reply|इंतज़ार|ମେସେଜ୍/i.test(combined)) {
    const contact = sender || (/राहुल|rahul/i.test(combined) ? "Rahul" : undefined);
    add({
      id: "fb-auto-reply",
      kind: "auto_reply",
      label: contact ? `Auto Reply · ${contact}` : "Auto Reply",
      sublabel: appName,
      prompt: isOdia
        ? `P, ଆମ ଶେଷ କଥାବାର୍ତ୍ତା ଅନୁଯାୟୀ ${contact ? `${contact} କୁ ` : ""}${appName} ରେ ଗୋଟିଏ ସ୍ମାର୍ଟ auto-reply ପ୍ରସ୍ତୁତ କରି ପଠାଅ।`
        : isHindi
        ? `P, हमारी आखिरी बातचीत के हिसाब से ${contact ? `${contact} को ` : ""}${appName} पर एक स्मार्ट auto-reply तैयार करके भेजो।`
        : `P, draft and send an automatic reply${contact ? ` to ${contact}` : ""} on ${appName} based on our last conversation.`,
    });
    add({
      id: "fb-send-msg",
      kind: "send_message",
      label: contact ? `Send Message · ${contact}` : "Send Message",
      sublabel: appName,
      prompt: isOdia
        ? `P, ${contact ? `${contact} କୁ ` : ""}${appName} ରେ ମେସେଜ୍ ପଠାଅ।`
        : isHindi
        ? `P, ${contact ? `${contact} को ` : ""}${appName} पर मैसेज भेजो।`
        : `P, send a message${contact ? ` to ${contact}` : ""} on ${appName}.`,
    });
  }

  if (/meeting|schedule|calendar|plan|chai|coffee|मीटिंग|प्लान|चाय|कॉफी|कल|शाम|ମିଟିଂ|କାଲି|ସନ୍ଧ୍ୟା/i.test(combined)) {
    add({
      id: "fb-schedule",
      kind: "schedule_meeting",
      label: "Schedule Meeting",
      sublabel: "Calendar",
      prompt: isOdia
        ? "P, ଆମ ଶେଷ କଥାବାର୍ତ୍ତା ଅନୁଯାୟୀ Google Calendar ରେ ମିଟିଂ ଶେଡ୍ୟୁଲ୍ କର।"
        : isHindi
        ? "P, हमारी पिछली बातचीत के हिसाब से Google Calendar में मीटिंग शेड्यूल करो।"
        : "P, schedule a meeting on Google Calendar based on our last conversation.",
    });
  }

  if (/alarm|wake|sleep|bed|morning|नींद|सुबह|अलार्म|बिस्तर|ଆଲାର୍ମ|ସକାଳ/i.test(combined)) {
    add({
      id: "fb-alarm",
      kind: "set_alarm",
      label: "Set Alarm",
      sublabel: "Clock",
      prompt: isOdia
        ? "P, ମୋ ପାଇଁ ଗୋଟିଏ ଆଲାର୍ମ ସେଟ୍ କରିଦିଅ।"
        : isHindi
        ? "P, मेरे लिए एक अलार्म सेट कर दो।"
        : "P, set an alarm for me.",
    });
  }

  if (results.length < 3) {
    add({
      id: "fb-schedule-default",
      kind: "schedule_meeting",
      label: "Schedule Meeting",
      sublabel: "Calendar",
      prompt: isOdia
        ? "P, ମୋ ପରବର୍ତ୍ତୀ ମିଟିଂ Google Calendar ରେ ଶେଡ୍ୟୁଲ୍ କର।"
        : isHindi
        ? "P, मेरी अगली मीटिंग Google Calendar में शेड्यूल करो।"
        : "P, schedule a meeting on Google Calendar.",
    });
    add({
      id: "fb-msg-default",
      kind: "send_message",
      label: "Send Message",
      sublabel: "WhatsApp",
      prompt: isOdia
        ? "P, WhatsApp ରେ ମେସେଜ୍ ପଠାଇବାରେ ସାହାଯ୍ୟ କର।"
        : isHindi
        ? "P, WhatsApp पर एक मैसेज भेजने में मदद करो।"
        : "P, help me send a message on WhatsApp.",
    });
    add({
      id: "fb-autoreply-default",
      kind: "auto_reply",
      label: "Auto Reply",
      sublabel: "Smart Draft",
      prompt: isOdia
        ? "P, ଶେଷ କଥାବାର୍ତ୍ତା ଅନୁଯାୟୀ ତୁରନ୍ତ ଗୋଟିଏ ସ୍ମାର୍ଟ auto-reply ପଠାଅ।"
        : isHindi
        ? "P, आखिरी बातचीत के हिसाब से तुरंत एक स्मार्ट auto-reply भेजो।"
        : "P, draft and send a smart auto-reply based on the last conversation.",
    });
  }

  return results;
}

const INITIAL_VISIBLE_MESSAGES = 50;

function useLiveClock(timeZone: string, isLowPowerActive: boolean) {
  const [nowClock, setNowClock] = useState(() => new Date());

  useEffect(() => {
    const intervalMs = isLowPowerActive ? 15_000 : 1000;
    const id = window.setInterval(() => setNowClock(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [isLowPowerActive]);

  const clockTime = nowClock.toLocaleTimeString([], {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    ...(isLowPowerActive ? {} : { second: "2-digit" }),
  });
  const clockDate = nowClock.toLocaleDateString([], {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return { clockTime, clockDate };
}

const LiveClockHeaderLine = memo(function LiveClockHeaderLine({
  timeZone,
  isLowPowerActive,
}: {
  timeZone: string;
  isLowPowerActive: boolean;
}) {
  const { clockTime, clockDate } = useLiveClock(timeZone, isLowPowerActive);
  return (
    <p className="text-xs text-slate-400 font-mono-tabular">
      {clockTime} · {clockDate}
    </p>
  );
});

const LiveClockHudCard = memo(function LiveClockHudCard({
  timeZone,
  hudPhase,
  isLowPowerActive,
}: {
  timeZone: string;
  hudPhase: HudPalettePhase;
  isLowPowerActive: boolean;
}) {
  const { clockTime, clockDate } = useLiveClock(timeZone, isLowPowerActive);
  return (
    <div className="p-3.5 rounded-xl bg-[var(--hud-bg)] border border-[var(--hud-border-accent)] space-y-1">
      <p className="text-[11px] uppercase tracking-wider text-[var(--hud-accent-text)] font-medium">
        Live Clock & Calendar View · {HUD_PALETTE_META[hudPhase].label}
      </p>
      <p className="font-mono-tabular text-lg font-semibold text-white">
        {clockTime}
      </p>
      <p className="text-xs text-slate-300">
        {clockDate} · P sees this screen snapshot on every message
      </p>
    </div>
  );
});

interface ChatMessageBubbleProps {
  msg: ChatMessage;
  todayStr: string;
  isStreaming?: boolean;
  onReplayVoice: (text: string, emotion?: VoiceEmotion) => void;
}

const ChatMessageBubble = memo(function ChatMessageBubble({
  msg,
  todayStr,
  isStreaming = false,
  onReplayVoice,
}: ChatMessageBubbleProps) {
  const formattedStamp = useMemo(() => {
    const msgDate = new Date(msg.timestamp);
    const isToday = msgDate.toDateString() === todayStr;
    return isToday
      ? msgDate.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })
      : `${msgDate.toLocaleDateString([], {
          month: "short",
          day: "numeric",
        })} · ${msgDate.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}`;
  }, [msg.timestamp, todayStr]);

  return (
    <div
      className={`flex flex-col ${
        msg.role === "user" ? "items-end" : "items-start"
      }`}
    >
      <div
        className={`max-w-[88%] sm:max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
          msg.role === "user"
            ? "bg-[var(--hud-accent)] text-white"
            : "bg-[var(--hud-surface-alt)] text-slate-100 border border-white/8"
        }`}
      >
        <div className="flex items-center justify-between gap-3 mb-1">
          <span className="text-xs font-medium opacity-80">
            {msg.role === "user"
              ? [
                  "Goutam",
                  msg.hasScreenView ? "Screen shared" : null,
                  msg.sentiment && msg.sentiment !== "neutral"
                    ? `${msg.sentiment} mood`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : msg.incomingNotification
              ? `P.I · ${msg.incomingNotification.appName} from ${msg.incomingNotification.sender}`
              : msg.emotion
              ? `P.I · ${msg.emotion} tone`
              : "P.I"}
          </span>
          <span className="text-[11px] opacity-60 font-mono-tabular">
            {formattedStamp}
          </span>
        </div>
        <p>{msg.text}</p>

        {msg.externalSource && (
          <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-400/25 text-[11px] text-emerald-200">
            <Shield className="w-3 h-3 shrink-0" />
            <span>
              Data-only guard · {msg.externalSource.kind === "webpage" ? "Webpage" : "Doc"}:{" "}
              {msg.externalSource.label}
            </span>
          </div>
        )}

        {msg.role === "pee" && !isStreaming && (
          <div className="mt-2 pt-2 border-t border-white/8 flex items-center justify-end">
            <button
              type="button"
              onClick={() => onReplayVoice(msg.text, msg.emotion)}
              className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/8 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Play voice</span>
            </button>
          </div>
        )}
      </div>

      {msg.memorySaved && msg.memorySaved.length > 0 && (
        <div className="mt-2 max-w-[88%] px-3.5 py-2 rounded-xl bg-[#0D1117] border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
          <BookmarkCheck className="w-4 h-4 shrink-0" />
          <span>Saved to memory: {msg.memorySaved.join(" · ")}</span>
        </div>
      )}

      {msg.actions &&
        msg.actions.map((action) => (
          <div
            key={action.id}
            className="mt-2 w-full max-w-[88%] p-3.5 rounded-2xl bg-[var(--hud-bg)] border border-[var(--hud-border-accent)] space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--hud-accent-text)]">
                <Smartphone className="w-4 h-4" />
                <span>{action.summary}</span>
              </div>
              <a
                href={action.uriScheme}
                target="_top"
                className="min-h-[34px] px-3 py-1 rounded-lg bg-[var(--hud-accent)] hover:bg-[var(--hud-accent-hover)] text-white text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <p className="text-[11px] text-slate-400 font-mono-tabular">
              {action.packageName}
            </p>
            <ol className="text-xs text-slate-300 list-decimal pl-4 space-y-0.5">
              {action.steps.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ol>
          </div>
        ))}
    </div>
  );
});

export function AssistantView({
  isOn,
  isMicOpen,
  status,
  messages,
  streamingMessage,
  settings,
  hudPhase,
  wakeLockActive,
  isListening,
  isLowPowerActive,
  isSlowNetwork = false,
  activeTtsEngine = "gemini",
  heardHint = null,
  batteryLevel,
  isCharging,
  errorMsg,
  screenMode,
  screenStream,
  screenVideoRef,
  uploadedScreen,
  onTogglePower,
  onSendMessage,
  onReplayVoice,
  onToggleScreenShare,
  onSelectScreenImage,
  onClearUploadedScreen,
  onUpdateSettings,
  onOpenQrScanner,
  attachedDocument = null,
  attachedWebpageUrl = null,
  onSelectDocumentFile,
  onSetAttachedWebpageUrl,
  onClearAttachedExternal,
}: AssistantViewProps) {
  const [inputText, setInputText] = useState("");
  const [showAllMessages, setShowAllMessages] = useState(false);
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "auto" });
  }, [messages.length, streamingMessage?.id, streamingMessage?.text]);

  useEffect(() => {
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream, screenVideoRef]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (status === "thinking") return;
    const hasAttached = Boolean(attachedDocument || attachedWebpageUrl);
    if (!inputText.trim() && !hasAttached) return;
    const text =
      inputText.trim() ||
      (settings.language === "or"
        ? "ଏହାକୁ ପଢ଼ି ଏହାର ମୁଖ୍ୟ କଥା ସରଳ ଭାଷାରେ କୁହ।"
        : settings.language === "hi"
        ? "इसे पढ़कर मुख्य बातें सरल भाषा में बताओ।"
        : "Read this and summarize the key points clearly.");
    setInputText("");
    await onSendMessage(text);
  };

  const localTz = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
    []
  );
  const todayStr = new Date().toDateString();

  const hiddenCount =
    !showAllMessages && messages.length > INITIAL_VISIBLE_MESSAGES
      ? messages.length - INITIAL_VISIBLE_MESSAGES
      : 0;
  const visibleMessages = useMemo(
    () => (hiddenCount > 0 ? messages.slice(hiddenCount) : messages),
    [hiddenCount, messages]
  );

  const suggestedActions = useMemo(() => {
    const lastPee = [...messages].reverse().find((m) => m.role === "pee");
    if (lastPee?.suggestedActions && lastPee.suggestedActions.length > 0) {
      return lastPee.suggestedActions;
    }
    return deriveFallbackSuggestedActions(messages, settings.language);
  }, [messages, settings.language]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 space-y-4">
        <VoiceOrb
          isOn={isOn}
          isMicOpen={isMicOpen}
          status={status}
          voiceName={settings.voiceName}
          wakeLockActive={wakeLockActive}
          isListening={isListening}
          isLowPowerActive={isLowPowerActive}
          isSlowNetwork={isSlowNetwork}
          activeTtsEngine={activeTtsEngine}
          heardHint={heardHint}
          batteryLevel={batteryLevel}
          isCharging={isCharging}
          onTogglePower={onTogglePower}
        />

        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--hud-surface)] border border-white/8 space-y-3 transition-colors duration-500">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-white">
                Screen &amp; QR View for P.I
              </p>
              <LiveClockHeaderLine
                timeZone={localTz}
                isLowPowerActive={isLowPowerActive}
              />
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleScreenShare}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  screenMode !== "off"
                    ? "bg-[var(--hud-accent)] hover:bg-[var(--hud-accent-hover)] text-white"
                    : "bg-[var(--hud-bg)] hover:bg-[var(--hud-surface-alt)] border border-white/10 text-slate-200"
                }`}
              >
                {screenMode !== "off" ? (
                  <>
                    <MonitorOff className="w-3.5 h-3.5" />
                    <span>Stop View</span>
                  </>
                ) : (
                  <>
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Share Screen</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenQrScanner}
                aria-label="Scan QR code"
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--hud-bg)] hover:bg-[var(--hud-surface-alt)] border border-white/10 text-xs font-medium text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-[var(--hud-accent-text)]" />
                <span>Scan QR</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Upload screen image"
                className="min-h-[38px] min-w-[38px] px-2.5 py-1.5 rounded-xl bg-[var(--hud-bg)] hover:bg-[var(--hud-surface-alt)] border border-white/10 text-xs text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onSelectScreenImage(file);
                  e.target.value = "";
                }}
              />
              {onSelectDocumentFile && (
                <>
                  <button
                    type="button"
                    onClick={() => docInputRef.current?.click()}
                    aria-label="Attach text document"
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[var(--hud-bg)] hover:bg-[var(--hud-surface-alt)] border border-white/10 text-xs text-slate-200 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Doc</span>
                  </button>
                  <input
                    ref={docInputRef}
                    type="file"
                    accept=".txt,.md,.csv,.json,.html,.htm,.xml,.log,text/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onSelectDocumentFile(file);
                      e.target.value = "";
                    }}
                  />
                </>
              )}
              {onSetAttachedWebpageUrl && (
                <button
                  type="button"
                  onClick={() => setShowUrlBar((prev) => !prev)}
                  aria-label="Attach webpage URL"
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    showUrlBar || attachedWebpageUrl
                      ? "bg-[var(--hud-accent)] border-[var(--hud-border-accent)] text-white"
                      : "bg-[var(--hud-bg)] hover:bg-[var(--hud-surface-alt)] border-white/10 text-slate-200"
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Web</span>
                </button>
              )}
            </div>
          </div>

          {showUrlBar && onSetAttachedWebpageUrl && (
            <div className="flex items-center gap-2 pt-1">
              <input
                type="url"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="https://example.com (webpage treated as data only)"
                className="flex-1 min-h-[36px] px-3 py-1 rounded-xl bg-[var(--hud-bg)] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--hud-accent-text)]"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = urlDraft.trim();
                  if (!trimmed) return;
                  onClearAttachedExternal?.();
                  onSetAttachedWebpageUrl(trimmed);
                  setShowUrlBar(false);
                }}
                className="min-h-[36px] px-3 py-1 rounded-xl bg-[var(--hud-accent)] hover:bg-[var(--hud-accent-hover)] text-white text-xs font-medium cursor-pointer shrink-0"
              >
                Attach
              </button>
            </div>
          )}

          {(attachedDocument || attachedWebpageUrl) && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-xs text-emerald-200">
              <div className="flex items-center gap-2 min-w-0">
                <Shield className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                <span className="truncate">
                  {attachedDocument
                    ? `Doc (Data-Only): ${attachedDocument.name}`
                    : `Webpage (Data-Only): ${attachedWebpageUrl}`}
                </span>
              </div>
              {onClearAttachedExternal && (
                <button
                  type="button"
                  onClick={onClearAttachedExternal}
                  aria-label="Remove attached webpage or document"
                  className="p-1 rounded hover:bg-white/10 text-emerald-100 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {screenMode === "live" && (
            <div className="relative rounded-xl overflow-hidden bg-[var(--hud-bg)] border border-[var(--hud-border-accent)] aspect-video">
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain"
              />
              <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/75 text-[11px] text-slate-200 font-mono-tabular">
                Live screen feed · P can see your screen
              </div>
            </div>
          )}

          {screenMode === "hud" && !uploadedScreen && (
            <LiveClockHudCard
              timeZone={localTz}
              hudPhase={hudPhase}
              isLowPowerActive={isLowPowerActive}
            />
          )}

          {uploadedScreen && (
            <div className="relative rounded-xl overflow-hidden bg-[var(--hud-bg)] border border-[var(--hud-border-accent)]">
              <img
                src={uploadedScreen.previewUrl}
                alt="Attached screen view"
                className="w-full max-h-40 object-contain"
              />
              <button
                type="button"
                onClick={onClearUploadedScreen}
                aria-label="Remove screen image"
                className="absolute top-2 right-2 min-w-[32px] min-h-[32px] rounded-lg bg-black/75 hover:bg-black text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-[var(--hud-surface)] border border-white/8 space-y-2.5 transition-colors duration-500">
          <p className="text-xs text-slate-400">
            {settings.language === "or"
              ? "P.I (P) କୁ ଏହା କହି ଦେଖନ୍ତୁ"
              : settings.language === "hi"
              ? "P.I (P) से ये बोलकर देखें"
              : "Try asking P.I (P)"}
          </p>
          <div className="flex flex-col gap-2">
            {(settings.language === "or"
              ? QUICK_PROMPTS_OR
              : settings.language === "hi"
              ? QUICK_PROMPTS_HI
              : QUICK_PROMPTS_EN
            ).map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={status === "thinking"}
                onClick={() => onSendMessage(prompt)}
                className="min-h-[44px] w-full text-left px-3.5 py-2.5 rounded-xl bg-[var(--hud-bg)] hover:bg-[var(--hud-surface-alt)] border border-white/6 text-xs sm:text-sm text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="lg:col-span-7 flex flex-col rounded-3xl bg-[var(--hud-surface)] border border-white/8 overflow-hidden min-h-[460px] lg:h-[640px] transition-colors duration-500">
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/file_000000005c3c8211b29a482b44fe5cc5_9bf867b7.png"
              alt="P.I Logo"
              className="w-10 h-10 rounded-full object-cover ring-1 ring-emerald-400/35 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-display text-lg font-semibold text-white truncate">
                P.I — Personal Intelligence
              </h1>
              <p className="text-xs text-slate-400 truncate">
                For Goutam · Call him &quot;P&quot; · Screen-aware &amp; 2-day memory
              </p>
            </div>
          </div>
          <span className="text-xs text-slate-400 font-mono-tabular shrink-0">
            48h · {messages.length} msgs
          </span>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mx-4 mt-4 p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-xs sm:text-sm text-rose-200"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {messages.length === 0 && !streamingMessage ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
              <img
                src="/assets/aistudio/file_000000005c3c8211b29a482b44fe5cc5_9bf867b7.png"
                alt="P.I Personal Intelligence Logo"
                className="w-20 h-20 rounded-full object-cover ring-2 ring-emerald-400/40 shadow-lg mb-4"
              />
              <p className="font-display text-xl font-semibold text-white">
                Hey Goutam, P.I is on standby
              </p>
              <p className="mt-2 text-sm text-slate-400 max-w-md leading-relaxed">
                Tap <strong className="text-slate-200 font-medium">Turn On</strong> to start App &amp; Mic together. Then say <strong className="text-slate-200 font-medium">&quot;P mic on kar&quot;</strong> once at the start—after that P listens and replies continuously.
              </p>
            </div>
          ) : (
            <>
              {hiddenCount > 0 && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllMessages(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-[var(--hud-bg)] hover:bg-[var(--hud-surface-alt)] border border-white/10 text-xs text-slate-300 cursor-pointer"
                  >
                    Show {hiddenCount} earlier messages
                  </button>
                </div>
              )}

              {visibleMessages.map((msg) => (
                <ChatMessageBubble
                  key={msg.id}
                  msg={msg}
                  todayStr={todayStr}
                  onReplayVoice={onReplayVoice}
                />
              ))}

              {streamingMessage && (
                <ChatMessageBubble
                  msg={streamingMessage}
                  todayStr={todayStr}
                  isStreaming
                  onReplayVoice={onReplayVoice}
                />
              )}
            </>
          )}
          <div ref={endRef} />
        </div>

        <div
          aria-label="Suggested Actions"
          className="px-3 sm:px-4 py-2.5 border-t border-white/8 bg-[var(--hud-bg)]/60 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Suggested Actions
            </span>
            <button
              type="button"
              onClick={() =>
                void onUpdateSettings({
                  autoReplyEnabled: !settings.autoReplyEnabled,
                })
              }
              aria-pressed={Boolean(settings.autoReplyEnabled)}
              className={`min-h-[28px] px-2.5 py-0.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                settings.autoReplyEnabled
                  ? "bg-[var(--hud-accent)] border-[var(--hud-border-accent)] text-white"
                  : "bg-[var(--hud-surface-alt)] border-white/10 text-slate-300 hover:text-white"
              }`}
            >
              <Zap className="w-3 h-3" />
              <span>
                Auto-Reply: {settings.autoReplyEnabled ? "On" : "Off"}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {suggestedActions.map((action) => {
              const Icon = getActionIcon(action.kind);
              const isAutoReplyBtn = action.kind === "auto_reply";
              return (
                <button
                  key={action.id}
                  type="button"
                  disabled={status === "thinking"}
                  onClick={() => {
                    if (action.kind === "scan_qr") {
                      onOpenQrScanner();
                    } else {
                      void onSendMessage(action.prompt);
                    }
                  }}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                    isAutoReplyBtn
                      ? "bg-[var(--hud-accent)]/18 hover:bg-[var(--hud-accent)]/30 border-[var(--hud-border-accent)] text-[var(--hud-accent-text)]"
                      : "bg-[var(--hud-surface-alt)] hover:brightness-110 border-white/10 text-slate-200"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{action.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          aria-label="Quick Actions"
          className="px-3 sm:px-4 py-2 border-t border-white/8 bg-[var(--hud-surface-alt)]/45 flex items-center gap-2 overflow-x-auto"
        >
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 whitespace-nowrap shrink-0 mr-1">
            Quick Actions
          </span>
          {(
            [
              {
                id: "qa-reminder",
                label: "Set a reminder",
                icon: BellPlus,
                onClick: () =>
                  void onSendMessage(
                    settings.language === "or"
                      ? "P, ମୋ ପାଇଁ ଗୋଟିଏ ରିମାଇଣ୍ଡର ସେଟ୍ କର।"
                      : settings.language === "hi"
                      ? "P, मेरे लिए एक रिमाइंडर सेट करो।"
                      : "P, set a reminder for me."
                  ),
              },
              {
                id: "qa-schedule",
                label: "Check schedule",
                icon: CalendarClock,
                onClick: () =>
                  void onSendMessage(
                    settings.language === "or"
                      ? "P, ଆଜି ଆଉ କାଲିର ମୋ ଶେଡ୍ୟୁଲ୍ ଆଉ ମିଟିଂ ଚେକ୍ କରି କୁହ।"
                      : settings.language === "hi"
                      ? "P, आज और कल का मेरा शेड्यूल और मीटिंग्स चेक करके बताओ।"
                      : "P, check my schedule and upcoming meetings."
                  ),
              },
              {
                id: "qa-summarize",
                label: "Summarize my day",
                icon: Sparkles,
                onClick: () =>
                  void onSendMessage(
                    settings.language === "or"
                      ? "P, ଆଜିର ସମ୍ପୂର୍ଣ୍ଣ କଥାବାର୍ତ୍ତା ଆଉ ମୋ ଦିନର ଗୋଟିଏ ଛୋଟ ସାରାଂଶ କୁହ।"
                      : settings.language === "hi"
                      ? "P, आज की पूरी बातचीत और मेरे दिन की एक छोटी समरी बताओ।"
                      : "P, summarize my day and recent tasks so far."
                  ),
              },
              {
                id: "qa-qr",
                label: "Scan QR",
                icon: QrCode,
                onClick: () => onOpenQrScanner(),
              },
            ] as const
          ).map((qa) => {
            const QIcon = qa.icon;
            return (
              <button
                key={qa.id}
                type="button"
                disabled={status === "thinking"}
                onClick={qa.onClick}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-[var(--hud-bg)] hover:bg-[var(--hud-accent)]/20 border border-white/10 hover:border-[var(--hud-border-accent)] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <QIcon className="w-3.5 h-3.5 text-[var(--hud-accent-text)] shrink-0" />
                <span>{qa.label}</span>
              </button>
            );
          })}
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-3 sm:p-4 border-t border-white/8 bg-[var(--hud-input)] flex items-center gap-2 transition-colors duration-500"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              !isOn
                ? "App & Mic off · Tap Turn On button or type below..."
                : isMicOpen
                ? 'P Active · Boliye (band karne ke liye "mute" bolein)...'
                : 'Mic On · Shuru karne ke liye "P mic on kar" bolein...'
            }
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[var(--hud-surface-alt)] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--hud-accent-text)]"
          />

          <button
            type="submit"
            disabled={
              status === "thinking" ||
              (!inputText.trim() && !attachedDocument && !attachedWebpageUrl)
            }
            aria-label="Send message"
            className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-[var(--hud-accent)] hover:bg-[var(--hud-accent-hover)] disabled:opacity-40 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>
    </div>
  );
}
