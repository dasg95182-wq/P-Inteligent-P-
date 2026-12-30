import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
  type TouchEvent,
  type WheelEvent,
} from "react";
import {
  ArrowUp,
  Camera,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Plus,
  UserCheck,
  UserPlus,
  Volume2,
  X,
} from "lucide-react";
import type { EdgeVisualizerState } from "./EdgeRgbVisualizer";
import type {
  ChatMessage,
  PeeSettings,
  PeeStatus,
  UserIdentityPhoto,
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
  userPhoto?: UserIdentityPhoto | null;
  onToggleMicMute: () => void;
  onClose: () => void;
  onSendMessage: (text: string) => Promise<void>;
  onReplayVoice?: (text: string, emotion?: VoiceEmotion) => void;
  onToggleScreenShare: () => Promise<void>;
  onSelectScreenImage: (file: File) => void;
  onClearUploadedScreen: () => void;
  onOpenQrScanner: () => void;
  onSaveUserPhoto?: (file: File, name?: string) => Promise<void>;
}

export function LiveVoiceScreen({
  isMicOpen,
  status,
  settings,
  messages,
  streamingMessage = null,
  heardHint = null,
  errorMsg,
  screenMode,
  screenStream,
  screenVideoRef,
  uploadedScreen,
  attachedDocument = null,
  attachedWebpageUrl = null,
  energyRef,
  userPhoto = null,
  onToggleMicMute,
  onClose,
  onSendMessage,
  onReplayVoice,
  onToggleScreenShare,
  onSelectScreenImage,
  onClearUploadedScreen,
  onOpenQrScanner,
  onSaveUserPhoto,
}: LiveVoiceScreenProps) {
  const [inputText, setInputText] = useState("");
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const screenFileInputRef = useRef<HTMLInputElement | null>(null);
  const identityFileInputRef = useRef<HTMLInputElement | null>(null);
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const statusRef = useRef(status);
  const isMicOpenRef = useRef(isMicOpen);
  const showTranscriptRef = useRef(showTranscript);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    isMicOpenRef.current = isMicOpen;
  }, [isMicOpen]);
  useEffect(() => {
    showTranscriptRef.current = showTranscript;
  }, [showTranscript]);

  useEffect(() => {
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream, screenVideoRef]);

  useEffect(() => {
    if (showTranscript && transcriptScrollRef.current) {
      transcriptScrollRef.current.scrollTop =
        transcriptScrollRef.current.scrollHeight;
    }
  }, [messages.length, showTranscript, streamingMessage?.text]);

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

  // ChatGPT-style fluid swirling liquid cloud orb canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let smoothLevel = 0;
    let phase = 0;
    let lastTime = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const width = rect.width;
      const height = rect.height;
      const cx = width / 2;
      const cy = height / 2;
      const compact = showTranscriptRef.current;
      const baseRadius = Math.min(width, height) * (compact ? 0.42 : 0.37);

      ctx.clearRect(0, 0, width, height);

      const energy = energyRef.current;
      const curStatus = statusRef.current;
      const micActive = isMicOpenRef.current;
      const isSpeaking = curStatus === "speaking" || energy.source === "ai";
      const isThinking = curStatus === "thinking";
      const isListening = micActive && !isSpeaking && !isThinking;
      const muted = !micActive && !isSpeaking && !isThinking;

      let targetLevel = 0;
      if (isSpeaking) {
        const live = Math.max(0, energy.level);
        const synth = prefersReducedMotion
          ? 0.25
          : 0.28 +
            0.22 * Math.abs(Math.sin(phase * 2.8)) +
            0.14 * Math.abs(Math.sin(phase * 4.9 + 0.9));
        targetLevel = Math.min(1, Math.max(live * 1.25, synth));
      } else if (isListening) {
        const live = Math.max(0, energy.level);
        const breath = prefersReducedMotion
          ? 0.08
          : 0.08 + 0.06 * Math.sin(phase * 1.6);
        targetLevel = Math.min(1, Math.max(live * 1.4, breath));
      } else if (isThinking) {
        targetLevel = prefersReducedMotion
          ? 0.18
          : 0.22 + 0.1 * Math.sin(phase * 3.0);
      } else {
        targetLevel = 0.02;
      }

      const lerpFactor = Math.min(1, dt * (targetLevel > smoothLevel ? 11 : 5.5));
      smoothLevel += (targetLevel - smoothLevel) * lerpFactor;

      if (!prefersReducedMotion) {
        phase +=
          dt * (isSpeaking ? 2.1 : isThinking ? 1.8 : isListening ? 1.0 : 0.35);
      }

      const orbScale = 1 + smoothLevel * (isSpeaking ? 0.11 : 0.065);
      const radius = baseRadius * orbScale;

      // Soft delicate outer aura
      const haloRadius = radius * (1.35 + smoothLevel * 0.2);
      const halo = ctx.createRadialGradient(
        cx,
        cy,
        radius * 0.55,
        cx,
        cy,
        haloRadius
      );
      if (muted) {
        halo.addColorStop(0, "rgba(16, 185, 129, 0.10)");
        halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      } else {
        halo.addColorStop(
          0,
          `rgba(52, 211, 153, ${0.22 + smoothLevel * 0.18})`
        );
        halo.addColorStop(
          0.55,
          `rgba(16, 185, 129, ${0.08 + smoothLevel * 0.08})`
        );
        halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      // Clip cleanly to a smooth ChatGPT-style circular orb
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      // Base luminous fluid sphere gradient (deep emerald-teal -> soft mint sky -> bright white sky-top)
      const bgGrad = ctx.createLinearGradient(
        cx - radius * 0.5,
        cy - radius,
        cx + radius * 0.6,
        cy + radius
      );
      if (muted) {
        bgGrad.addColorStop(0, "#134e4a");
        bgGrad.addColorStop(0.55, "#064e3b");
        bgGrad.addColorStop(1, "#022c22");
      } else if (isSpeaking) {
        bgGrad.addColorStop(0, "#ecfdf5");
        bgGrad.addColorStop(0.32, "#6ee7b7");
        bgGrad.addColorStop(0.7, "#10b981");
        bgGrad.addColorStop(1, "#047857");
      } else if (isThinking) {
        bgGrad.addColorStop(0, "#d1fae5");
        bgGrad.addColorStop(0.45, "#34d399");
        bgGrad.addColorStop(1, "#0f766e");
      } else {
        bgGrad.addColorStop(0, "#f0fdfa");
        bgGrad.addColorStop(0.35, "#a7f3d0");
        bgGrad.addColorStop(0.72, "#10b981");
        bgGrad.addColorStop(1, "#065f46");
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      // Swirling organic cloud/marble lobes inside the orb (ChatGPT Advanced Voice style)
      const clouds = [
        {
          orbitX: Math.sin(phase * 0.65) * radius * 0.36,
          orbitY: Math.cos(phase * 0.52) * radius * 0.32,
          r: radius * (0.85 + smoothLevel * 0.14),
          colorInner: muted
            ? "rgba(52, 211, 153, 0.22)"
            : "rgba(255, 255, 255, 0.85)",
          colorOuter: "rgba(255, 255, 255, 0)",
        },
        {
          orbitX: Math.cos(phase * 0.8 + 1.9) * radius * 0.42,
          orbitY: Math.sin(phase * 0.72 + 1.2) * radius * 0.34,
          r: radius * (0.9 + smoothLevel * 0.16),
          colorInner: muted
            ? "rgba(20, 184, 166, 0.18)"
            : "rgba(167, 243, 208, 0.82)",
          colorOuter: "rgba(16, 185, 129, 0)",
        },
        {
          orbitX: Math.sin(phase * 0.95 + 3.4) * radius * 0.38,
          orbitY: Math.cos(phase * 0.63 + 2.7) * radius * 0.4,
          r: radius * (0.8 + smoothLevel * 0.12),
          colorInner: muted
            ? "rgba(6, 78, 59, 0.45)"
            : "rgba(5, 150, 105, 0.72)",
          colorOuter: "rgba(5, 150, 105, 0)",
        },
        {
          orbitX: Math.cos(phase * 0.55 + 4.5) * radius * 0.28,
          orbitY: Math.sin(phase * 0.92 + 4.1) * radius * 0.32,
          r: radius * (0.72 + smoothLevel * 0.18),
          colorInner: muted
            ? "rgba(45, 212, 191, 0.12)"
            : "rgba(13, 148, 136, 0.6)",
          colorOuter: "rgba(13, 148, 136, 0)",
        },
      ];

      ctx.globalCompositeOperation = "screen";
      for (const c of clouds) {
        const g = ctx.createRadialGradient(
          cx + c.orbitX,
          cy + c.orbitY,
          radius * 0.04,
          cx + c.orbitX,
          cy + c.orbitY,
          c.r
        );
        g.addColorStop(0, c.colorInner);
        g.addColorStop(1, c.colorOuter);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx + c.orbitX, cy + c.orbitY, c.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Billowing inner cloud highlight waves moving gently upward
      ctx.globalCompositeOperation = "source-over";
      const waveCount = 3;
      for (let w = 0; w < waveCount; w++) {
        const waveAmp = radius * (0.08 + smoothLevel * 0.11);
        const waveY =
          cy +
          radius * (0.18 + w * 0.18) -
          smoothLevel * radius * 0.12 +
          Math.sin(phase * 0.8 + w * 1.4) * radius * 0.06;
        ctx.beginPath();
        ctx.moveTo(cx - radius, cy + radius);
        for (let x = -radius; x <= radius; x += Math.max(4, radius / 18)) {
          const normX = x / radius;
          const y =
            waveY +
            Math.sin(normX * 2.8 + phase * (1.2 + w * 0.35) + w * 2.1) *
              waveAmp +
            Math.cos(normX * 1.6 - phase * 0.9 + w) * (waveAmp * 0.5);
          ctx.lineTo(cx + x, y);
        }
        ctx.lineTo(cx + radius, cy + radius);
        ctx.closePath();
        ctx.fillStyle = muted
          ? `rgba(2, 44, 34, ${0.22 + w * 0.08})`
          : `rgba(255, 255, 255, ${0.14 + (2 - w) * 0.08 + smoothLevel * 0.08})`;
        ctx.fill();
      }

      // Subtle glossy spherical rim highlight (classic ChatGPT orb sheen)
      const rimGrad = ctx.createRadialGradient(
        cx - radius * 0.25,
        cy - radius * 0.32,
        radius * 0.1,
        cx,
        cy,
        radius
      );
      rimGrad.addColorStop(0, muted ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.34)");
      rimGrad.addColorStop(0.65, "rgba(255,255,255,0)");
      rimGrad.addColorStop(1, "rgba(2, 44, 34, 0.28)");
      ctx.fillStyle = rimGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      // Rotating thin shimmer arc when thinking
      if (isThinking && !prefersReducedMotion) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
        ctx.lineWidth = Math.max(2, radius * 0.025);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.95, phase * 2.6, phase * 2.6 + 1.15);
        ctx.stroke();
      }

      ctx.restore();

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [energyRef]);

  const handleOrbAreaTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleOrbAreaTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null) return;
    const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current;
    const deltaY = endY - touchStartYRef.current;
    touchStartYRef.current = null;
    // Swipe down on the orb reveals text chat messages (ChatGPT Live gesture)
    if (!showTranscript && deltaY > 45) {
      setShowTranscript(true);
    } else if (showTranscript && deltaY < -45) {
      setShowTranscript(false);
    }
  };

  const handleOrbAreaWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (!showTranscript && e.deltaY > 24) {
      setShowTranscript(true);
    } else if (showTranscript && e.deltaY < -24) {
      setShowTranscript(false);
    }
  };

  const handleTranscriptWheel = (e: WheelEvent<HTMLDivElement>) => {
    const el = transcriptScrollRef.current;
    if (showTranscript && el && el.scrollTop <= 0 && e.deltaY < -35) {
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
    setShowTranscript(true);
    await onSendMessage(text);
  };

  const hasTypedText = Boolean(
    inputText.trim() || uploadedScreen || attachedDocument || attachedWebpageUrl
  );

  const statusLabel =
    status === "speaking"
      ? "Speaking"
      : status === "thinking"
      ? "Thinking"
      : isMicOpen
      ? "Listening"
      : "Muted";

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

      {/* Orb header container — smoothly collapses into a compact live header orb when transcript is visible */}
      <div
        onTouchStart={handleOrbAreaTouchStart}
        onTouchEnd={handleOrbAreaTouchEnd}
        onWheel={handleOrbAreaWheel}
        className={`w-full flex flex-col items-center transition-all duration-300 ease-out select-none ${
          showTranscript
            ? "shrink-0 pt-4 pb-3 border-b border-white/10 bg-black/95"
            : "flex-1 justify-center px-6 min-h-0"
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (showTranscript) setShowTranscript(false);
          }}
          aria-label={
            showTranscript
              ? "Return to full screen Live orb"
              : `Philos Live voice — ${statusLabel}`
          }
          className={`flex items-center justify-center transition-all duration-300 ${
            showTranscript
              ? "w-16 h-16 cursor-pointer"
              : "w-64 h-64 sm:w-72 sm:h-72 cursor-default"
          }`}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />
        </button>

        <p
          className={`text-sm font-medium tracking-wide text-emerald-300/90 transition-all duration-200 ${
            showTranscript ? "mt-1 text-xs" : "mt-5"
          }`}
        >
          {statusLabel}
        </p>

        {!showTranscript && heardHint && (
          <p className="mt-2 text-xs text-zinc-400 text-center max-w-sm truncate">
            {heardHint}
          </p>
        )}

        {errorMsg && (
          <p
            role="alert"
            className="mt-2.5 px-4 py-2 rounded-2xl bg-rose-950/60 border border-rose-500/35 text-xs text-rose-200 text-center max-w-sm"
          >
            {errorMsg}
          </p>
        )}

        <button
          type="button"
          onClick={() => setShowTranscript((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/8 transition-colors cursor-pointer ${
            showTranscript ? "mt-1.5" : "mt-6"
          }`}
        >
          {showTranscript ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Hide chat</span>
            </>
          ) : (
            <>
              <span>Scroll down for chat</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>

      {/* Slide-in live conversation text messages (ChatGPT Live style) */}
      {showTranscript && (
        <div
          ref={transcriptScrollRef}
          onWheel={handleTranscriptWheel}
          onTouchStart={handleTranscriptTouchStart}
          onTouchEnd={handleTranscriptTouchEnd}
          className="flex-1 overflow-y-auto px-4 py-4 min-h-0"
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
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        isUser
                          ? "bg-[#1f1f22] text-white"
                          : "bg-transparent text-zinc-100 border border-white/10"
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">
                        {msg.text}
                      </p>
                      {!isUser && onReplayVoice && msg.text && !streamingMessage && (
                        <button
                          type="button"
                          onClick={() => onReplayVoice(msg.text, msg.emotion)}
                          aria-label="Replay voice reply"
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-emerald-300/80 hover:text-emerald-200 cursor-pointer"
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
          </div>
        </div>
      )}

      {/* Bottom: Rounded ChatGPT-style box with +, Ask Philos, mic mute, and white round X */}
      <div className="w-full max-w-3xl mx-auto px-3 sm:px-4 pb-safe pb-4 pt-2 shrink-0 bg-black">
        {(screenMode !== "off" ||
          uploadedScreen ||
          attachedDocument ||
          attachedWebpageUrl) && (
          <div className="mb-2 px-3.5 py-2 rounded-2xl bg-[#171717] border border-white/10 flex items-center justify-between gap-3 text-xs">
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
                    ? "Screen sharing live"
                    : screenMode === "hud"
                    ? "HUD share active"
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
                  className="min-h-[30px] px-2.5 rounded-full text-[11px] font-medium text-zinc-200 hover:bg-white/10 cursor-pointer"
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
                  void onSaveUserPhoto(file, userPhoto?.name || "Me");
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
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                screenMode !== "off" || uploadedScreen
                  ? "bg-emerald-500/20 text-emerald-300"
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
              className="w-10 h-10 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black flex items-center justify-center transition-colors shrink-0 cursor-pointer"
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
                ? "bg-white/10 text-emerald-300 hover:bg-white/15"
                : "bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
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
