import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import {
  ArrowUp,
  AudioLines,
  BookmarkCheck,
  Camera,
  ExternalLink,
  ImagePlus,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Plus,
  Shield,
  Smartphone,
  UserCheck,
  UserPlus,
  Volume2,
  X,
} from "lucide-react";
import type {
  ChatMessage,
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
  heardHint?: string | null;
  errorMsg: string | null;
  screenMode: "off" | "live" | "hud";
  screenStream: MediaStream | null;
  screenVideoRef: RefObject<HTMLVideoElement | null>;
  uploadedScreen: {
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null;
  onToggleMic: () => void;
  onOpenLive: () => void;
  onSendMessage: (text: string) => Promise<void>;
  onReplayVoice: (text: string, emotion?: VoiceEmotion) => void;
  onToggleScreenShare: () => Promise<void>;
  onSelectScreenImage: (file: File) => void;
  onClearUploadedScreen: () => void;
  onOpenQrScanner: () => void;
  attachedDocument?: { name: string; text: string } | null;
  attachedWebpageUrl?: string | null;
  userPhoto?: UserIdentityPhoto | null;
  onSaveUserPhoto?: (file: File, name?: string) => Promise<void>;
}

const INITIAL_VISIBLE_MESSAGES = 50;

interface ChatMessageBubbleProps {
  msg: ChatMessage;
  isStreaming?: boolean;
  onReplayVoice: (text: string, emotion?: VoiceEmotion) => void;
}

const ChatMessageBubble = memo(function ChatMessageBubble({
  msg,
  isStreaming = false,
  onReplayVoice,
}: ChatMessageBubbleProps) {
  if (msg.role === "user") {
    return (
      <div className="flex flex-col items-end">
        <div className="max-w-[85%] sm:max-w-[75%] rounded-3xl px-4 py-2.5 bg-[#1e1e1e] text-white text-[15px] leading-relaxed">
          <p className="whitespace-pre-wrap break-words">{msg.text}</p>
          {msg.hasScreenView && (
            <p className="mt-1 text-[11px] text-emerald-300/90">Screen shared</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start">
      <div className="max-w-[92%] sm:max-w-[86%] text-zinc-100 text-[15px] leading-relaxed space-y-2">
        {msg.incomingNotification && (
          <p className="text-xs font-medium text-emerald-300">
            {msg.incomingNotification.appName} · {msg.incomingNotification.sender}
          </p>
        )}

        <p className="whitespace-pre-wrap break-words">{msg.text}</p>

        {msg.externalSource && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#141414] border border-emerald-500/30 text-[11px] text-emerald-300">
            <Shield className="w-3 h-3 shrink-0" />
            <span>
              {msg.externalSource.kind === "webpage" ? "Webpage" : "Doc"}:{" "}
              {msg.externalSource.label}
            </span>
          </div>
        )}

        {msg.groundingSources && msg.groundingSources.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
            <span className="font-medium text-emerald-400">Sources:</span>
            {msg.groundingSources.map((src, idx) => (
              <a
                key={`${src.uri}-${idx}`}
                href={src.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-white underline decoration-white/20 underline-offset-2 max-w-[200px]"
              >
                <span className="truncate">{src.title}</span>
                <ExternalLink className="w-3 h-3 shrink-0 opacity-75" />
              </a>
            ))}
          </div>
        )}

        {!isStreaming && (
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => onReplayVoice(msg.text, msg.emotion)}
              className="min-h-[30px] px-2.5 py-1 rounded-full text-xs text-zinc-400 hover:text-white hover:bg-white/10 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Play</span>
            </button>
          </div>
        )}
      </div>

      {msg.memorySaved && msg.memorySaved.length > 0 && (
        <div className="mt-2 max-w-[90%] px-3 py-1.5 rounded-2xl bg-[#111111] border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
          <BookmarkCheck className="w-4 h-4 shrink-0" />
          <span>Saved to memory: {msg.memorySaved.join(" · ")}</span>
        </div>
      )}

      {msg.actions &&
        msg.actions.map((action) => (
          <div
            key={action.id}
            className="mt-2 w-full max-w-[90%] p-3.5 rounded-2xl bg-[#121212] border border-emerald-500/30 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <Smartphone className="w-4 h-4" />
                <span>{action.summary}</span>
              </div>
              <a
                href={action.uriScheme}
                target="_top"
                className="min-h-[32px] px-3 py-1 rounded-full bg-emerald-500 text-black text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>Open</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <p className="text-[11px] text-zinc-500 font-mono-tabular">
              {action.packageName}
            </p>
            <ol className="text-xs text-zinc-300 list-decimal pl-4 space-y-0.5">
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
  heardHint = null,
  errorMsg,
  screenMode,
  screenStream,
  screenVideoRef,
  uploadedScreen,
  onToggleMic,
  onOpenLive,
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
    const hasAttached = Boolean(
      uploadedScreen || attachedDocument || attachedWebpageUrl
    );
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

  const hiddenCount =
    !showAllMessages && messages.length > INITIAL_VISIBLE_MESSAGES
      ? messages.length - INITIAL_VISIBLE_MESSAGES
      : 0;
  const visibleMessages = useMemo(
    () => (hiddenCount > 0 ? messages.slice(hiddenCount) : messages),
    [hiddenCount, messages]
  );

  const hasTypedText = Boolean(
    inputText.trim() || uploadedScreen || attachedDocument || attachedWebpageUrl
  );

  const micActive = isOn && isMicOpen;

  return (
    <div className="min-h-dvh h-dvh w-full bg-black flex flex-col">
      {screenMode === "live" && (
        <video
          ref={screenVideoRef}
          autoPlay
          playsInline
          muted
          className="hidden"
        />
      )}

      {/* Full black scrollable chat message list */}
      <div className="flex-1 overflow-y-auto px-4 pt-16 pb-4">
        <div className="max-w-3xl mx-auto min-h-full flex flex-col">
          {messages.length === 0 && !streamingMessage ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4">
              <img
                src="/assets/aistudio/file_00000000aee88208983f1987ed72d2d0_a0d1ed67.png"
                alt="Philos Logo"
                className="w-20 h-20 rounded-2xl object-cover ring-1 ring-white/15 mb-4"
              />
              <h1 className="font-display text-2xl font-semibold text-white tracking-tight">
                Ask Philos
              </h1>
            </div>
          ) : (
            <div className="space-y-6 py-2">
              {hiddenCount > 0 && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllMessages(true)}
                    className="px-3.5 py-1.5 rounded-full bg-[#171717] border border-white/10 text-xs text-zinc-200 hover:bg-[#222222] cursor-pointer"
                  >
                    Show {hiddenCount} earlier messages
                  </button>
                </div>
              )}

              {visibleMessages.map((msg) => (
                <ChatMessageBubble
                  key={msg.id}
                  msg={msg}
                  onReplayVoice={onReplayVoice}
                />
              ))}

              {streamingMessage && (
                <ChatMessageBubble
                  msg={streamingMessage}
                  isStreaming
                  onReplayVoice={onReplayVoice}
                />
              )}
            </div>
          )}

          {status === "thinking" && !streamingMessage && (
            <p className="text-xs text-emerald-400 py-2">Philos is thinking...</p>
          )}

          <div ref={endRef} />
        </div>
      </div>

      {/* Bottom rounded ChatGPT-style composer */}
      <div className="w-full bg-black px-3 sm:px-4 pt-2 pb-safe pb-3 shrink-0">
        <div className="max-w-3xl mx-auto space-y-2">
          {errorMsg && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-2xl bg-rose-950/60 border border-rose-500/35 text-xs text-rose-200"
            >
              {errorMsg}
            </div>
          )}

          {heardHint && !errorMsg && (
            <p className="px-2 text-xs text-zinc-400 truncate">{heardHint}</p>
          )}

          {(screenMode !== "off" ||
            uploadedScreen ||
            attachedDocument ||
            attachedWebpageUrl) && (
            <div className="px-3.5 py-2 rounded-2xl bg-[#171717] border border-white/10 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-emerald-300">
                {uploadedScreen ? (
                  <img
                    src={uploadedScreen.previewUrl}
                    alt="Attached preview"
                    className="w-6 h-6 rounded-md object-cover border border-white/15 shrink-0"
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
                    attachedDocument ? attachedDocument.name : null,
                    attachedWebpageUrl ? "Webpage attached" : null,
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
                    className="min-h-[30px] px-2.5 rounded-full text-[11px] font-medium text-zinc-200 hover:bg-white/10 whitespace-nowrap cursor-pointer"
                  >
                    Stop Share
                  </button>
                )}
                {uploadedScreen && (
                  <button
                    type="button"
                    onClick={onClearUploadedScreen}
                    aria-label="Remove attached photo"
                    className="w-7 h-7 rounded-full text-zinc-300 hover:bg-white/10 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="relative flex items-center gap-1.5 rounded-[28px] bg-[#171717] border border-white/12 px-2 py-1.5"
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
                  className="absolute bottom-full left-0 mb-3 w-64 rounded-2xl bg-[#1a1a1a] border border-white/12 p-1.5 z-30 shadow-2xl space-y-0.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsPlusMenuOpen(false);
                      void onToggleScreenShare();
                    }}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-sm whitespace-nowrap cursor-pointer ${
                      screenMode !== "off"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "text-zinc-100 hover:bg-white/8"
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
                      {screenMode === "hud" ? "HUD" : "Live"}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsPlusMenuOpen(false);
                      screenFileInputRef.current?.click();
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-left text-sm text-zinc-100 hover:bg-white/8 whitespace-nowrap cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4 shrink-0 text-zinc-300" />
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
                      className={`w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-sm whitespace-nowrap cursor-pointer ${
                        userPhoto
                          ? "text-emerald-300 hover:bg-white/8"
                          : "text-zinc-100 hover:bg-white/8"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {userPhoto ? (
                          <UserCheck className="w-4 h-4 shrink-0" />
                        ) : (
                          <UserPlus className="w-4 h-4 shrink-0 text-zinc-300" />
                        )}
                        <span className="truncate">
                          {userPhoto
                            ? `Update My Photo (${userPhoto.name})`
                            : "Save My Photo"}
                        </span>
                      </span>
                      {userPhoto && (
                        <img
                          src={`data:${userPhoto.mimeType};base64,${userPhoto.imageBase64}`}
                          alt={userPhoto.name}
                          className="w-5 h-5 rounded-full object-cover ring-1 ring-white/25 shrink-0"
                        />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsPlusMenuOpen(false);
                      onOpenQrScanner();
                    }}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-left text-sm text-zinc-100 hover:bg-white/8 whitespace-nowrap cursor-pointer"
                  >
                    <Camera className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>Scan QR Code</span>
                  </button>

                  {uploadedScreen && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsPlusMenuOpen(false);
                        onClearUploadedScreen();
                      }}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-left text-sm text-rose-300 hover:bg-white/8 whitespace-nowrap cursor-pointer"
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
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
                  screenMode !== "off" || uploadedScreen
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-zinc-200 hover:bg-white/10"
                }`}
              >
                <Plus
                  className={`w-5 h-5 ${
                    isPlusMenuOpen ? "rotate-45" : "rotate-0"
                  }`}
                />
              </button>
            </div>

            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Ask Philos"
              className="flex-1 min-w-0 min-h-[40px] bg-transparent px-2 text-sm sm:text-[15px] text-white placeholder:text-zinc-500 focus:outline-none"
            />

            {hasTypedText ? (
              <button
                type="submit"
                disabled={status === "thinking"}
                aria-label="Send message"
                className="w-10 h-10 rounded-full bg-white hover:bg-zinc-200 disabled:opacity-40 text-black flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ArrowUp className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onToggleMic}
                aria-label={micActive ? "Turn off microphone" : "Turn on microphone"}
                title={micActive ? "Mic on" : "Mic"}
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
                  micActive
                    ? "bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                    : "text-zinc-200 hover:bg-white/10"
                }`}
              >
                {micActive ? (
                  <MicOff className="w-5 h-5" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenLive}
              aria-label="Open Live voice mode"
              title="Live"
              className="w-10 h-10 rounded-full bg-[#10b981] hover:bg-[#34d399] text-black flex items-center justify-center shrink-0 cursor-pointer"
            >
              <AudioLines className="w-5 h-5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
