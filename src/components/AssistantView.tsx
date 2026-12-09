import { memo, useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import {
  Send,
  Volume2,
  BookmarkCheck,
  ExternalLink,
  Smartphone,
  Shield,
  Camera,
  Plus,
  Monitor,
  MonitorOff,
  ImagePlus,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { VoiceOrb } from "./VoiceOrb";
import type {
  ChatMessage,
  HudPalettePhase,
  PeeSettings,
  PeeStatus,
  UserIdentityPhoto,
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
  userPhoto?: UserIdentityPhoto | null;
  onSaveUserPhoto?: (file: File, name?: string) => Promise<void>;
  onDeleteUserPhoto?: () => Promise<void>;
}

const INITIAL_VISIBLE_MESSAGES = 50;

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
        className={`max-w-[88%] sm:max-w-[80%] rounded-[22px] px-4 py-3 text-sm leading-relaxed ${
          msg.role === "user"
            ? "liquid-glass-accent text-white"
            : "liquid-glass-subtle text-slate-100"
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
          <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg liquid-glass-subtle border-emerald-400/35 text-[11px] text-emerald-200">
            <Shield className="w-3 h-3 shrink-0" />
            <span>
              Data-only guard · {msg.externalSource.kind === "webpage" ? "Webpage" : "Doc"}:{" "}
              {msg.externalSource.label}
            </span>
          </div>
        )}

        {msg.groundingSources && msg.groundingSources.length > 0 && (
          <div className="mt-2.5 pt-2 liquid-line-t flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300/85">
            <span className="font-medium text-[var(--hud-accent-text)]">Sources:</span>
            {msg.groundingSources.map((src, idx) => (
              <a
                key={`${src.uri}-${idx}`}
                href={src.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-white underline decoration-white/25 underline-offset-2 transition-colors max-w-[200px]"
              >
                <span className="truncate">{src.title}</span>
                <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
              </a>
            ))}
          </div>
        )}

        {msg.role === "pee" && !isStreaming && (
          <div className="mt-2 pt-2 liquid-line-t flex items-center justify-end">
            <button
              type="button"
              onClick={() => onReplayVoice(msg.text, msg.emotion)}
              className="min-h-[34px] px-3 py-1 rounded-xl text-xs text-slate-200 hover:text-white hover:bg-white/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Play voice</span>
            </button>
          </div>
        )}
      </div>

      {msg.memorySaved && msg.memorySaved.length > 0 && (
        <div className="mt-2 max-w-[88%] px-3.5 py-2 rounded-2xl liquid-glass-subtle border-emerald-400/35 text-xs text-emerald-300 flex items-center gap-2">
          <BookmarkCheck className="w-4 h-4 shrink-0" />
          <span>Saved to memory: {msg.memorySaved.join(" · ")}</span>
        </div>
      )}

      {msg.actions &&
        msg.actions.map((action) => (
          <div
            key={action.id}
            className="mt-2 w-full max-w-[88%] p-3.5 rounded-2xl liquid-glass-subtle border-[var(--hud-border-accent)] space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--hud-accent-text)]">
                <Smartphone className="w-4 h-4" />
                <span>{action.summary}</span>
              </div>
              <a
                href={action.uriScheme}
                target="_top"
                className="min-h-[34px] px-3 py-1 rounded-xl liquid-glass-accent text-white text-xs font-medium inline-flex items-center gap-1 transition-all hover:brightness-110 whitespace-nowrap shrink-0"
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
  onOpenQrScanner,
  attachedDocument = null,
  attachedWebpageUrl = null,
  userPhoto = null,
  onSaveUserPhoto,
}: AssistantViewProps) {
  const [inputText, setInputText] = useState("");
  const [showAllMessages, setShowAllMessages] = useState(false);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const screenFileInputRef = useRef<HTMLInputElement | null>(null);
  const identityFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isPlusMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        plusMenuRef.current &&
        !plusMenuRef.current.contains(event.target as Node)
      ) {
        setIsPlusMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsPlusMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isPlusMenuOpen]);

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
    const hasAttached = Boolean(uploadedScreen || attachedDocument || attachedWebpageUrl);
    if (!inputText.trim() && !hasAttached) return;
    const text =
      inputText.trim() ||
      (uploadedScreen
        ? settings.language === "or"
          ? "ଏହି ଫଟୋ ବିଷୟରେ ବିସ୍ତାରରେ କୁହ ଏବଂ ଏଥିରେ କିଏ ଅଛନ୍ତି ଚିହ୍ନଟ କର।"
          : settings.language === "hi"
          ? "इस फोटो के बारे में विस्तार से बताओ और पहचानो कि इसमें कौन है।"
          : "Describe this photo in detail and check who is in it."
        : settings.language === "or"
        ? "ଏହାକୁ ପଢ଼ି ଏହାର ମୁଖ୍ୟ କଥା ସରଳ ଭାଷାରେ କୁହ।"
        : settings.language === "hi"
        ? "इसे पढ़कर मुख्य बातें सरल भाषा में बताओ।"
        : "Read this and summarize the key points clearly.");
    setInputText("");
    await onSendMessage(text);
  };

  const todayStr = new Date().toDateString();

  const hiddenCount =
    !showAllMessages && messages.length > INITIAL_VISIBLE_MESSAGES
      ? messages.length - INITIAL_VISIBLE_MESSAGES
      : 0;
  const visibleMessages = useMemo(
    () => (hiddenCount > 0 ? messages.slice(hiddenCount) : messages),
    [hiddenCount, messages]
  );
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

        {screenMode === "live" && (
          <video
            ref={screenVideoRef}
            autoPlay
            playsInline
            muted
            className="hidden"
          />
        )}
      </section>

      <section className="lg:col-span-7 flex flex-col rounded-[28px] liquid-glass overflow-hidden min-h-[460px] lg:h-[640px] transition-colors duration-500">
        <div className="px-5 py-4 liquid-line-b flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/file_000000005c3c8211b29a482b44fe5cc5_9bf867b7.png"
              alt="P.I Logo"
              className="w-10 h-10 rounded-full object-cover ring-1 ring-white/25 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-display text-lg font-semibold text-white truncate">
                P.I — Personal Intelligence
              </h1>
              <p className="text-xs text-slate-300/80 truncate">
                For Goutam · Call him &quot;P&quot; · Screen-aware &amp; 2-day memory
              </p>
            </div>
          </div>
          <span className="text-xs text-slate-300/80 font-mono-tabular shrink-0">
            48h · {messages.length} msgs
          </span>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mx-4 mt-4 p-3.5 rounded-2xl liquid-glass-subtle border-rose-400/35 text-xs sm:text-sm text-rose-200"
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
                Tap <strong className="text-slate-200 font-medium">Turn On</strong> to start App &amp; Mic together. Then say <strong className="text-slate-200 font-medium">&quot;P&quot;</strong> once at the start—after that P listens and replies continuously.
              </p>
            </div>
          ) : (
            <>
              {hiddenCount > 0 && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllMessages(true)}
                    className="px-3.5 py-1.5 rounded-xl liquid-glass-btn text-xs text-slate-200 cursor-pointer"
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

        {(screenMode !== "off" || uploadedScreen) && (
          <div className="px-4 py-2 liquid-line-t bg-white/[0.02] flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 min-w-0 text-[var(--hud-accent-text)]">
              {uploadedScreen ? (
                <img
                  src={uploadedScreen.previewUrl}
                  alt="Shared screen preview"
                  className="w-7 h-7 rounded-lg object-cover border border-white/20 shrink-0"
                />
              ) : (
                <Monitor className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">
                {[
                  screenMode === "live"
                    ? "Live screen sharing active"
                    : screenMode === "hud"
                    ? "HUD screen share active"
                    : null,
                  uploadedScreen ? "Photo attached" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {screenMode !== "off" && (
                <button
                  type="button"
                  onClick={() => void onToggleScreenShare()}
                  className="min-h-[36px] px-2.5 rounded-xl text-xs font-medium text-slate-200 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Stop Share
                </button>
              )}
              {uploadedScreen && (
                <button
                  type="button"
                  onClick={onClearUploadedScreen}
                  aria-label="Remove attached photo"
                  className="min-w-[36px] min-h-[36px] px-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="p-3 sm:p-4 liquid-line-t bg-white/[0.03] backdrop-blur-xl flex items-center gap-2 transition-colors duration-500 relative"
        >
          <div ref={plusMenuRef} className="relative shrink-0">
            <input
              ref={screenFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onSelectScreenImage(file);
                }
                e.target.value = "";
              }}
            />

            <input
              ref={identityFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && onSaveUserPhoto) {
                  void onSaveUserPhoto(file, userPhoto?.name || "Goutam");
                }
                e.target.value = "";
              }}
            />

            {isPlusMenuOpen && (
              <div
                role="menu"
                aria-label="Screen share and photo options"
                className="absolute bottom-full left-0 mb-2.5 w-64 rounded-2xl liquid-glass p-1.5 z-30 shadow-2xl space-y-1"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsPlusMenuOpen(false);
                    void onToggleScreenShare();
                  }}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-sm transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-accent-text)] ${
                    screenMode !== "off"
                      ? "bg-[var(--hud-accent-soft)] text-[var(--hud-accent-text)]"
                      : "text-slate-100 hover:bg-white/10"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {screenMode === "off" ? (
                      <Monitor className="w-4 h-4 shrink-0" />
                    ) : (
                      <MonitorOff className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {screenMode === "off"
                        ? "Screen Share"
                        : "Stop Screen Share"}
                    </span>
                  </span>
                  <span className="text-[11px] opacity-75">
                    {screenMode === "off"
                      ? "Live"
                      : screenMode === "live"
                      ? "Live"
                      : "HUD"}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsPlusMenuOpen(false);
                    screenFileInputRef.current?.click();
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-left text-sm text-slate-100 hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-accent-text)]"
                >
                  <ImagePlus className="w-4 h-4 shrink-0 text-slate-300" />
                  <span>Upload Photo</span>
                </button>

                {onSaveUserPhoto && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsPlusMenuOpen(false);
                      identityFileInputRef.current?.click();
                    }}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-sm transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-accent-text)] ${
                      userPhoto
                        ? "text-[var(--hud-accent-text)] hover:bg-white/10"
                        : "text-slate-100 hover:bg-white/10"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {userPhoto ? (
                        <UserCheck className="w-4 h-4 shrink-0" />
                      ) : (
                        <UserPlus className="w-4 h-4 shrink-0 text-slate-300" />
                      )}
                      <span className="truncate">
                        {userPhoto
                          ? `Update My Photo (${userPhoto.name})`
                          : "Save My Photo (Goutam)"}
                      </span>
                    </span>
                    {userPhoto && (
                      <img
                        src={`data:${userPhoto.mimeType};base64,${userPhoto.imageBase64}`}
                        alt={userPhoto.name}
                        className="w-5 h-5 rounded-full object-cover ring-1 ring-white/30 shrink-0"
                      />
                    )}
                  </button>
                )}

                {uploadedScreen && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsPlusMenuOpen(false);
                      onClearUploadedScreen();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-left text-sm text-rose-200 hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-accent-text)]"
                  >
                    <X className="w-4 h-4 shrink-0" />
                    <span>Remove Photo</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsPlusMenuOpen((prev) => !prev)}
              aria-label="Screen share and photo options"
              aria-expanded={isPlusMenuOpen}
              aria-haspopup="menu"
              title="Screen share & photos"
              className={`min-w-[44px] min-h-[44px] px-3 rounded-2xl liquid-glass-btn flex items-center justify-center transition-all shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hud-accent-text)] ${
                screenMode !== "off" || uploadedScreen
                  ? "border-[var(--hud-border-accent)] text-[var(--hud-accent-text)]"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              <Plus
                className={`w-4 h-4 transition-transform duration-200 ${
                  isPlusMenuOpen ? "rotate-45" : "rotate-0"
                }`}
              />
            </button>
          </div>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              !isOn
                ? "App & Mic off · Tap Turn On button or type below..."
                : isMicOpen
                ? 'P Active · Boliye (band karne ke liye "mute" bolein)...'
                : 'Mic On · Shuru karne ke liye "P" bolein...'
            }
            className="flex-1 min-w-0 min-h-[44px] px-4 py-2 rounded-2xl liquid-input text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--hud-accent-text)]"
          />

          <button
            type="button"
            onClick={onOpenQrScanner}
            aria-label="Scan QR code with camera"
            title="Scan QR code"
            className="min-w-[44px] min-h-[44px] px-3 rounded-2xl liquid-glass-btn text-[var(--hud-accent-text)] flex items-center justify-center transition-all shrink-0 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
          </button>

          <button
            type="submit"
            disabled={
              status === "thinking" ||
              (!inputText.trim() &&
                !uploadedScreen &&
                !attachedDocument &&
                !attachedWebpageUrl)
            }
            aria-label="Send message"
            className="min-w-[44px] min-h-[44px] px-4 rounded-2xl liquid-glass-accent hover:brightness-110 disabled:opacity-40 text-white flex items-center justify-center transition-all shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>
    </div>
  );
}
