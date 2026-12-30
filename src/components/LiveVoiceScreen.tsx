import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type TouchEvent,
  type WheelEvent,
} from "react";
import {
  ArrowUp,
  ImagePlus,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Plus,
  Volume2,
  X,
} from "lucide-react";
import { EditedImageCard } from "./EditedImageCard";
import { LiveFluidOrb, type LiveOrbState } from "./LiveFluidOrb";
import type { EdgeVisualizerState } from "./EdgeRgbVisualizer";
import type {
  ChatMessage,
  PeeSettings,
  PeeStatus,
  VoiceEmotion,
} from "../types/pee";

interface LiveVoiceScreenProps {
  isMicOpen: boolean;
  status: PeeStatus;
  settings: PeeSettings;
  messages: ChatMessage[];
  streamingMessage?: ChatMessage | null;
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
  attachedDocument?: { name: string; text: string } | null;
  attachedWebpageUrl?: string | null;
  energyRef: RefObject<EdgeVisualizerState>;
  aiAnalyserRef?: RefObject<AnalyserNode | null>;
  isEditingImage?: boolean;
  onToggleMicMute: () => void;
  onClose: () => void;
  onSendMessage: (text: string) => Promise<void>;
  onReplayVoice?: (text: string, emotion?: VoiceEmotion) => void;
  onToggleScreenShare: () => Promise<void>;
  onSelectScreenImage: (file: File) => void;
  onClearUploadedScreen: () => void;
}

export function LiveVoiceScreen({
  isMicOpen,
  status,
  settings,
  messages,
  streamingMessage = null,
  errorMsg,
  screenMode,
  screenStream,
  screenVideoRef,
  uploadedScreen,
  attachedDocument = null,
  attachedWebpageUrl = null,
  energyRef,
  aiAnalyserRef,
  isEditingImage = false,
  onToggleMicMute,
  onClose,
  onSendMessage,
  onReplayVoice,
  onToggleScreenShare,
  onSelectScreenImage,
  onClearUploadedScreen,
}: LiveVoiceScreenProps) {
  const [inputText, setInputText] = useState("");
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDraggingOrb, setIsDraggingOrb] = useState(false);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const screenFileInputRef = useRef<HTMLInputElement | null>(null);
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const didDragRef = useRef(false);

  useEffect(() => {
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream, screenVideoRef]);

  useEffect(() => {
    if (isEditingImage) {
      setShowTranscript(true);
    }
  }, [isEditingImage]);

  useEffect(() => {
    if (showTranscript && transcriptScrollRef.current) {
      transcriptScrollRef.current.scrollTop =
        transcriptScrollRef.current.scrollHeight;
    }
  }, [messages.length, showTranscript, streamingMessage?.text, isEditingImage]);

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

  // Direct touch/pointer drag on the center circle pulls down to reveal text chat
  const handleOrbPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null) return;
    activePointerIdRef.current = e.pointerId;
    dragStartYRef.current = e.clientY;
    didDragRef.current = false;
    setIsDraggingOrb(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
  };

  const handleOrbPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (
      activePointerIdRef.current !== e.pointerId ||
      dragStartYRef.current === null
    ) {
      return;
    }
    const deltaY = e.clientY - dragStartYRef.current;
    if (Math.abs(deltaY) > 6) {
      didDragRef.current = true;
    }
    if (!showTranscript) {
      const rubber = deltaY > 0 ? Math.min(130, deltaY * 0.78) : 0;
      setDragOffsetY(rubber);
    } else {
      const rubber = deltaY < 0 ? Math.max(-44, deltaY * 0.45) : 0;
      setDragOffsetY(rubber);
    }
  };

  const finishOrbDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (
      activePointerIdRef.current !== e.pointerId ||
      dragStartYRef.current === null
    ) {
      return;
    }
    const deltaY = e.clientY - dragStartYRef.current;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if not captured
    }
    activePointerIdRef.current = null;
    dragStartYRef.current = null;
    setIsDraggingOrb(false);
    setDragOffsetY(0);

    if (!showTranscript && deltaY > 45) {
      setShowTranscript(true);
    } else if (showTranscript && deltaY < -35) {
      setShowTranscript(false);
    }
  };

  const handleOrbAreaWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (!showTranscript && e.deltaY > 20) {
      setShowTranscript(true);
    } else if (showTranscript && e.deltaY < -20) {
      setShowTranscript(false);
    }
  };

  const handleTranscriptWheel = (e: WheelEvent<HTMLDivElement>) => {
    const el = transcriptScrollRef.current;
    if (showTranscript && el && el.scrollTop <= 0 && e.deltaY < -30) {
      setShowTranscript(false);
    }
  };

  const handleTranscriptTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTranscriptTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const el = transcriptScrollRef.current;
    if (touchStartYRef.current === null || !el) return;
    const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current;
    const deltaY = endY - touchStartYRef.current;
    touchStartYRef.current = null;
    if (el.scrollTop <= 4 && deltaY > 65) {
      setShowTranscript(false);
    }
  };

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
          ? "ଏହି ଫଟୋ ବିଷୟରେ ବିସ୍ତାରରେ କୁହ।"
          : settings.language === "hi"
          ? "इस फोटो के बारे में विस्तार से बताओ।"
          : "Describe this photo in detail."
        : settings.language === "or"
        ? "ଏହାକୁ ପଢ଼ି ଏହାର ମୁଖ୍ୟ କଥା ସରଳ ଭାଷାରେ କୁହ।"
        : settings.language === "hi"
        ? "इसे पढ़कर मुख्य बातें सरल भाषा में बताओ।"
        : "Read this and summarize the key points clearly.");
    setInputText("");
    setShowTranscript(true);
    await onSendMessage(text);
  };

  const hasTypedText = Boolean(
    inputText.trim() || uploadedScreen || attachedDocument || attachedWebpageUrl
  );

  const orbState: LiveOrbState =
    status === "speaking"
      ? "speaking"
      : status === "thinking"
      ? "thinking"
      : status === "off"
      ? "stopped"
      : isMicOpen && status === "listening"
      ? "listening"
      : isMicOpen
      ? "listening"
      : "idle";

  const visibleMessages = streamingMessage
    ? [...messages, streamingMessage]
    : messages;

  return (
    <div className="fixed inset-0 z-40 bg-black flex flex-col justify-between overflow-hidden">
      {screenMode === "live" && (
        <video
          ref={screenVideoRef}
          autoPlay
          playsInline
          muted
          className="hidden"
        />
      )}

      {/* Orb stage — exact geometric center on pure black background, zero text/logo/glow/graphics */}
      <div
        onPointerDown={handleOrbPointerDown}
        onPointerMove={handleOrbPointerMove}
        onPointerUp={finishOrbDrag}
        onPointerCancel={finishOrbDrag}
        onWheel={handleOrbAreaWheel}
        className={`w-full flex flex-col items-center select-none touch-none ${
          isDraggingOrb ? "" : "transition-all duration-300 ease-out"
        } ${
          showTranscript
            ? "shrink-0 pt-4 pb-3 border-b border-white/10 bg-black/95 relative z-10"
            : "fixed inset-0 justify-center items-center z-0"
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (didDragRef.current) {
              didDragRef.current = false;
              return;
            }
            if (showTranscript) setShowTranscript(false);
          }}
          aria-label={
            showTranscript
              ? "Return to full screen Live orb"
              : "Philos Live voice orb"
          }
          style={{
            transform:
              dragOffsetY !== 0
                ? `translate3d(0, ${dragOffsetY}px, 0) scale(${
                    showTranscript
                      ? 1
                      : Math.max(0.76, 1 - dragOffsetY / 520)
                  })`
                : undefined,
          }}
          className={`flex items-center justify-center rounded-full overflow-hidden touch-none focus:outline-none ${
            isDraggingOrb ? "" : "transition-all duration-300 ease-out"
          } ${
            showTranscript
              ? "w-16 h-16 cursor-pointer"
              : "w-[min(76vw,68vh,360px)] h-[min(76vw,68vh,360px)] cursor-grab active:cursor-grabbing"
          }`}
        >
          <LiveFluidOrb
            orbState={orbState}
            energyRef={energyRef}
            aiAnalyserRef={aiAnalyserRef}
          />
        </button>

        {!showTranscript && errorMsg && (
          <p
            role="alert"
            className="mt-4 px-4 py-2 rounded-2xl bg-white/8 border border-white/25 text-xs text-zinc-100 text-center max-w-sm"
          >
            {errorMsg}
          </p>
        )}
      </div>

      {/* Slide-in live conversation text messages (drag/scroll down on the orb) */}
      {showTranscript && (
        <div
          ref={transcriptScrollRef}
          onWheel={handleTranscriptWheel}
          onTouchStart={handleTranscriptTouchStart}
          onTouchEnd={handleTranscriptTouchEnd}
          className="flex-1 overflow-y-auto px-4 py-4 min-h-0 relative z-10 bg-black"
        >
          <div className="max-w-3xl mx-auto space-y-4">
            {visibleMessages.length === 0 ? (
              <p className="text-center text-sm text-zinc-500 py-10">
                Speak or type below — your live conversation will appear here.
              </p>
            ) : (
              visibleMessages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed space-y-2 ${
                        isUser
                          ? "bg-[#1f1f22] text-white"
                          : "bg-transparent text-zinc-100 border border-white/10"
                      }`}
                    >
                      {!isUser && msg.editedImageDataUrl && (
                        <EditedImageCard
                          dataUrl={msg.editedImageDataUrl}
                          mimeType={msg.editedImageMimeType}
                        />
                      )}
                      <p className="whitespace-pre-wrap break-words">
                        {msg.text}
                      </p>
                      {!isUser &&
                        onReplayVoice &&
                        msg.text &&
                        !msg.isImageEditError &&
                        !streamingMessage && (
                          <button
                            type="button"
                            onClick={() => onReplayVoice(msg.text, msg.emotion)}
                            aria-label="Replay voice reply"
                            className="mt-1 inline-flex items-center gap-1 text-[11px] text-zinc-300 hover:text-white cursor-pointer"
                          >
                            <Volume2 className="w-3 h-3" />
                            <span>Play</span>
                          </button>
                        )}
                    </div>
                  </div>
                );
              })
            )}
            {isEditingImage && (
              <p className="text-sm text-zinc-200 py-1">Editing your photo...</p>
            )}
          </div>
        </div>
      )}

      {/* Minimal bottom controls adapted cleanly for pure black background */}
      <div className="relative z-20 w-full max-w-3xl mx-auto px-3 sm:px-4 pb-safe pb-4 pt-2 shrink-0 mt-auto">
        {uploadedScreen && (
          <div className="mb-2 flex items-start gap-3 px-1">
            <div className="relative inline-block shrink-0">
              <img
                src={uploadedScreen.previewUrl}
                alt="Selected photo preview"
                className="w-16 h-16 rounded-xl object-cover border border-white/20 bg-[#141414]"
              />
              <button
                type="button"
                onClick={onClearUploadedScreen}
                aria-label="Remove attached photo"
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white text-black hover:bg-zinc-200 flex items-center justify-center shadow cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <p className="text-xs text-zinc-400 pt-2">
              Speak or type what to change in this photo, or ask a question about it.
            </p>
          </div>
        )}

        {(screenMode !== "off" || attachedDocument || attachedWebpageUrl) && (
          <div className="mb-2 px-3.5 py-2 rounded-2xl bg-[#171717] border border-white/10 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-white">
              <Monitor className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {[
                  screenMode === "live"
                    ? "Screen sharing live"
                    : screenMode === "hud"
                    ? "HUD share active"
                    : null,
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
                  className="min-h-[30px] px-2.5 rounded-full text-[11px] font-medium text-zinc-200 hover:bg-white/10 cursor-pointer"
                >
                  Stop Share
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

            {isPlusMenuOpen && (
              <div
                role="menu"
                aria-label="Screen share and photo options"
                className="absolute bottom-full left-0 mb-3 w-64 rounded-2xl bg-[#1a1a1a] border border-white/12 p-1.5 z-50 shadow-2xl space-y-0.5"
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
                      ? "bg-white/15 text-white"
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
                      {screenMode === "off" ? "Screen Share" : "Stop Screen Share"}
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
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsPlusMenuOpen((prev) => !prev)}
              aria-label="Screen share and photo options"
              aria-expanded={isPlusMenuOpen}
              aria-haspopup="menu"
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                screenMode !== "off" || uploadedScreen
                  ? "bg-white/20 text-white"
                  : "text-zinc-200 hover:bg-white/10"
              }`}
            >
              <Plus
                className={`w-5 h-5 transition-transform duration-150 ${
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

          {hasTypedText && (
            <button
              type="submit"
              disabled={status === "thinking"}
              aria-label="Send message"
              className="w-10 h-10 rounded-full bg-white hover:bg-zinc-200 disabled:opacity-40 text-black flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMicMute}
            aria-label={isMicOpen ? "Mute microphone" : "Unmute microphone"}
            title={isMicOpen ? "Mute mic" : "Unmute mic"}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              isMicOpen
                ? "bg-white/15 text-white hover:bg-white/25"
                : "bg-white/8 text-zinc-400 hover:bg-white/15"
            }`}
          >
            {isMicOpen ? (
              <Mic className="w-5 h-5" />
            ) : (
              <MicOff className="w-5 h-5" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Live screen"
            title="Close Live"
            className="w-10 h-10 rounded-full bg-white hover:bg-zinc-200 text-black flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
}
