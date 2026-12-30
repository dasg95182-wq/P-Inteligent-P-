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
  Camera,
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
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDraggingOrb, setIsDraggingOrb] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const screenFileInputRef = useRef<HTMLInputElement | null>(null);
  const identityFileInputRef = useRef<HTMLInputElement | null>(null);
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const didDragRef = useRef(false);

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

      // Soft delicate monochrome white outer aura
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
        halo.addColorStop(0, "rgba(255, 255, 255, 0.08)");
        halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      } else {
        halo.addColorStop(
          0,
          `rgba(255, 255, 255, ${0.22 + smoothLevel * 0.18})`
        );
        halo.addColorStop(
          0.55,
          `rgba(212, 212, 216, ${0.09 + smoothLevel * 0.08})`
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

      // Base luminous monochrome fluid sphere gradient (pure white -> pearl silver -> soft charcoal)
      const bgGrad = ctx.createLinearGradient(
        cx - radius * 0.5,
        cy - radius,
        cx + radius * 0.6,
        cy + radius
      );
      if (muted) {
        bgGrad.addColorStop(0, "#71717a");
        bgGrad.addColorStop(0.55, "#3f3f46");
        bgGrad.addColorStop(1, "#18181b");
      } else if (isSpeaking) {
        bgGrad.addColorStop(0, "#ffffff");
        bgGrad.addColorStop(0.35, "#f4f4f5");
        bgGrad.addColorStop(0.72, "#a1a1aa");
        bgGrad.addColorStop(1, "#52525b");
      } else if (isThinking) {
        bgGrad.addColorStop(0, "#fafafa");
        bgGrad.addColorStop(0.45, "#d4d4d8");
        bgGrad.addColorStop(1, "#52525b");
      } else {
        bgGrad.addColorStop(0, "#ffffff");
        bgGrad.addColorStop(0.38, "#e4e4e7");
        bgGrad.addColorStop(0.74, "#a1a1aa");
        bgGrad.addColorStop(1, "#3f3f46");
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      // Swirling organic white/silver cloud lobes inside the orb
      const clouds = [
        {
          orbitX: Math.sin(phase * 0.65) * radius * 0.36,
          orbitY: Math.cos(phase * 0.52) * radius * 0.32,
          r: radius * (0.85 + smoothLevel * 0.14),
          colorInner: muted
            ? "rgba(255, 255, 255, 0.2)"
            : "rgba(255, 255, 255, 0.9)",
          colorOuter: "rgba(255, 255, 255, 0)",
        },
        {
          orbitX: Math.cos(phase * 0.8 + 1.9) * radius * 0.42,
          orbitY: Math.sin(phase * 0.72 + 1.2) * radius * 0.34,
          r: radius * (0.9 + smoothLevel * 0.16),
          colorInner: muted
            ? "rgba(212, 212, 216, 0.16)"
            : "rgba(228, 228, 231, 0.84)",
          colorOuter: "rgba(228, 228, 231, 0)",
        },
        {
          orbitX: Math.sin(phase * 0.95 + 3.4) * radius * 0.38,
          orbitY: Math.cos(phase * 0.63 + 2.7) * radius * 0.4,
          r: radius * (0.8 + smoothLevel * 0.12),
          colorInner: muted
            ? "rgba(63, 63, 70, 0.42)"
            : "rgba(161, 161, 170, 0.68)",
          colorOuter: "rgba(161, 161, 170, 0)",
        },
        {
          orbitX: Math.cos(phase * 0.55 + 4.5) * radius * 0.28,
          orbitY: Math.sin(phase * 0.92 + 4.1) * radius * 0.32,
          r: radius * (0.72 + smoothLevel * 0.18),
          colorInner: muted
            ? "rgba(255, 255, 255, 0.1)"
            : "rgba(244, 244, 245, 0.58)",
          colorOuter: "rgba(244, 244, 245, 0)",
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
          ? `rgba(24, 24, 27, ${0.22 + w * 0.08})`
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
      rimGrad.addColorStop(
        0,
        muted ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.42)"
      );
      rimGrad.addColorStop(0.65, "rgba(255,255,255,0)");
      rimGrad.addColorStop(1, "rgba(0, 0, 0, 0.28)");
      ctx.fillStyle = rimGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      ctx.restore();

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [energyRef]);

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

      {/* Orb header container — pull/scroll down directly on the center orb to reveal chat */}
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
            ? "shrink-0 pt-4 pb-3 border-b border-white/10 bg-black/95"
            : "flex-1 justify-center px-6 min-h-0"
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
              : `Philos Live voice — ${statusLabel}`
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
          className={`flex items-center justify-center touch-none ${
            isDraggingOrb ? "" : "transition-all duration-300 ease-out"
          } ${
            showTranscript
              ? "w-16 h-16 cursor-pointer"
              : "w-64 h-64 sm:w-72 sm:h-72 cursor-grab active:cursor-grabbing"
          }`}
        >
          <canvas ref={canvasRef} className="w-full h-full block pointer-events-none" />
        </button>

        {!showTranscript && heardHint && (
          <p className="mt-4 text-xs text-zinc-400 text-center max-w-sm truncate">
            {heardHint}
          </p>
        )}

        {errorMsg && (
          <p
            role="alert"
            className="mt-3 px-4 py-2 rounded-2xl bg-white/8 border border-white/25 text-xs text-zinc-100 text-center max-w-sm"
          >
            {errorMsg}
          </p>
        )}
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
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-zinc-300 hover:text-white cursor-pointer"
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
            <div className="flex items-center gap-2 min-w-0 text-white">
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
                        ? "text-white hover:bg-white/8"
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
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-left text-sm text-zinc-200 hover:bg-white/8 whitespace-nowrap cursor-pointer"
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
