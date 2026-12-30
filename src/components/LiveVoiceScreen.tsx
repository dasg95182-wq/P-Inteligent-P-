import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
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
  const [viewport, setViewport] = useState<{ width: number; height: number }>(
    () =>
      typeof window !== "undefined"
        ? { width: window.innerWidth, height: window.innerHeight }
        : { width: 390, height: 844 }
  );
  const [bottomControlsHeight, setBottomControlsHeight] = useState(84);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const bottomControlsRef = useRef<HTMLDivElement | null>(null);
  const screenFileInputRef = useRef<HTMLInputElement | null>(null);
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const didDragRef = useRef(false);

  const DOCKED_ORB_SIZE = 68;
  const DOCK_BOTTOM_GAP = 12;
  const orbSize = Math.max(
    180,
    Math.min(viewport.width * 0.76, viewport.height * 0.68, 360)
  );
  const dockedScale = DOCKED_ORB_SIZE / orbSize;
  const dockedTranslateY = Math.max(
    0,
    viewport.height / 2 -
      bottomControlsHeight -
      DOCK_BOTTOM_GAP -
      DOCKED_ORB_SIZE / 2
  );

  useEffect(() => {
    const updateViewport = () => {
      const nextHeight = window.visualViewport?.height ?? window.innerHeight;
      const nextWidth = window.visualViewport?.width ?? window.innerWidth;
      setViewport({ width: nextWidth, height: nextHeight });
    };
    updateViewport();
    window.addEventListener("resize", updateViewport);
    window.visualViewport?.addEventListener("resize", updateViewport);
    return () => {
      window.removeEventListener("resize", updateViewport);
      window.visualViewport?.removeEventListener("resize", updateViewport);
    };
  }, []);

  useEffect(() => {
    const el = bottomControlsRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setBottomControlsHeight(h);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [uploadedScreen, screenMode, attachedDocument, attachedWebpageUrl]);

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

  // Drag DOWN on center orb moves it downward above the composer & reveals chat above.
  // Drag UP (or scroll up / tap) on the docked orb brings it right back to full center.
  const handleOrbPointerDown = (
    e: ReactPointerEvent<HTMLElement>
  ) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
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

  const handleOrbPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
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
      const clamped =
        deltaY >= 0
          ? Math.min(dockedTranslateY, deltaY * 0.92)
          : Math.max(-28, deltaY * 0.25);
      setDragOffsetY(clamped);
    } else {
      const clamped =
        deltaY <= 0
          ? Math.max(-dockedTranslateY, deltaY * 0.92)
          : Math.min(18, deltaY * 0.2);
      setDragOffsetY(clamped);
    }
  };

  const finishOrbDrag = (e: ReactPointerEvent<HTMLElement>) => {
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

  const handleOrbAreaWheel = (e: WheelEvent<HTMLElement>) => {
    if (!showTranscript && e.deltaY > 20) {
      setShowTranscript(true);
    } else if (showTranscript && e.deltaY < -20) {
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

  const baseTranslateY = showTranscript ? dockedTranslateY : 0;
  const rawTranslateY = baseTranslateY + dragOffsetY;
  const clampedProgress =
    dockedTranslateY > 0
      ? Math.max(0, Math.min(1, rawTranslateY / dockedTranslateY))
      : showTranscript
      ? 1
      : 0;
  const orbScale = 1 + (dockedScale - 1) * clampedProgress;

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

      {/* Full-screen drag backdrop when orb is centered */}
      {!showTranscript && (
        <div
          onPointerDown={handleOrbPointerDown}
          onPointerMove={handleOrbPointerMove}
          onPointerUp={finishOrbDrag}
          onPointerCancel={finishOrbDrag}
          onWheel={handleOrbAreaWheel}
          className="fixed inset-0 z-0 touch-none select-none cursor-grab active:cursor-grabbing"
        />
      )}

      {/* Chat transcript appears ABOVE the docked orb */}
      <div
        ref={transcriptScrollRef}
        className={`flex-1 overflow-y-auto px-4 pt-4 pb-2 min-h-0 relative z-10 bg-black overscroll-contain transition-opacity duration-300 ease-out ${
          showTranscript
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      >
        {showTranscript && (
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
        )}
      </div>

      {/* Reserved dock touch strip right above composer when transcript is open */}
      {showTranscript && (
        <div
          onPointerDown={handleOrbPointerDown}
          onPointerMove={handleOrbPointerMove}
          onPointerUp={finishOrbDrag}
          onPointerCancel={finishOrbDrag}
          onWheel={handleOrbAreaWheel}
          style={{ height: DOCKED_ORB_SIZE + DOCK_BOTTOM_GAP * 2 }}
          className="relative z-10 w-full shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
        />
      )}

      {/* Always-mounted GPU-transformed Live orb — glides DOWN above composer and back UP to center */}
      <button
        type="button"
        onPointerDown={handleOrbPointerDown}
        onPointerMove={handleOrbPointerMove}
        onPointerUp={finishOrbDrag}
        onPointerCancel={finishOrbDrag}
        onWheel={handleOrbAreaWheel}
        onClick={() => {
          if (didDragRef.current) {
            didDragRef.current = false;
            return;
          }
          if (showTranscript) setShowTranscript(false);
        }}
        aria-label={
          showTranscript
            ? "Drag up or tap to return Live orb to center"
            : "Philos Live voice orb — drag down to open chat"
        }
        style={{
          width: orbSize,
          height: orbSize,
          transform: `translate3d(-50%, calc(-50% + ${rawTranslateY}px), 0) scale(${orbScale})`,
          transition: isDraggingOrb
            ? "none"
            : "transform 380ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className="fixed left-1/2 top-1/2 z-20 flex items-center justify-center rounded-full overflow-hidden touch-none select-none focus:outline-none cursor-grab active:cursor-grabbing will-change-transform"
      >
        <LiveFluidOrb
          orbState={orbState}
          energyRef={energyRef}
          aiAnalyserRef={aiAnalyserRef}
        />
      </button>

      {!showTranscript && errorMsg && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-24 z-20 px-4 w-full flex justify-center pointer-events-none">
          <p
            role="alert"
            className="px-4 py-2 rounded-2xl bg-white/8 border border-white/25 text-xs text-zinc-100 text-center max-w-sm"
          >
            {errorMsg}
          </p>
        </div>
      )}

      {/* Minimal bottom controls adapted cleanly for pure black background */}
      <div
        ref={bottomControlsRef}
        className="relative z-40 w-full max-w-3xl mx-auto px-3 sm:px-4 pb-safe pb-4 pt-2 shrink-0"
      >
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
