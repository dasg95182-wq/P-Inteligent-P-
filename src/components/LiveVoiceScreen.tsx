import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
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
  X,
} from "lucide-react";
import type { EdgeVisualizerState } from "./EdgeRgbVisualizer";
import type { PeeSettings, PeeStatus, UserIdentityPhoto } from "../types/pee";

interface LiveVoiceScreenProps {
  isMicOpen: boolean;
  status: PeeStatus;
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
  attachedDocument?: { name: string; text: string } | null;
  attachedWebpageUrl?: string | null;
  energyRef: RefObject<EdgeVisualizerState>;
  userPhoto?: UserIdentityPhoto | null;
  onToggleMicMute: () => void;
  onClose: () => void;
  onSendMessage: (text: string) => Promise<void>;
  onToggleScreenShare: () => Promise<void>;
  onSelectScreenImage: (file: File) => void;
  onClearUploadedScreen: () => void;
  onOpenQrScanner: () => void;
  onSaveUserPhoto?: (file: File, name?: string) => Promise<void>;
}

const BAR_COUNT = 28;

export function LiveVoiceScreen({
  isMicOpen,
  status,
  settings,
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
  onToggleScreenShare,
  onSelectScreenImage,
  onClearUploadedScreen,
  onOpenQrScanner,
  onSaveUserPhoto,
}: LiveVoiceScreenProps) {
  const [inputText, setInputText] = useState("");
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const screenFileInputRef = useRef<HTMLInputElement | null>(null);
  const identityFileInputRef = useRef<HTMLInputElement | null>(null);

  const statusRef = useRef(status);
  const isMicOpenRef = useRef(isMicOpen);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    isMicOpenRef.current = isMicOpen;
  }, [isMicOpen]);

  useEffect(() => {
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream, screenVideoRef]);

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

  // Green voice-reactive equalizer sphere canvas loop (runs only while Live screen is mounted)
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
    const smoothBands = [0, 0, 0, 0];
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
      const baseRadius = Math.min(width, height) * 0.3;

      ctx.clearRect(0, 0, width, height);

      const energy = energyRef.current;
      const curStatus = statusRef.current;
      const micActive = isMicOpenRef.current;
      const isSpeaking = curStatus === "speaking" || energy.source === "ai";
      const isListening = micActive && !isSpeaking && curStatus !== "thinking";
      const isThinking = curStatus === "thinking";

      let targetLevel = 0;
      const targetBands = [0, 0, 0, 0];

      if (isSpeaking) {
        const live = Math.max(0, energy.level);
        const synth = prefersReducedMotion
          ? 0.25
          : 0.24 +
            0.2 * Math.abs(Math.sin(phase * 3.1)) +
            0.14 * Math.abs(Math.sin(phase * 5.7 + 1.1));
        targetLevel = Math.min(1, Math.max(live * 1.15, synth));
        for (let i = 0; i < 4; i++) {
          const b = energy.bands[i] ?? 0;
          const s = prefersReducedMotion
            ? 0.28
            : 0.22 + 0.34 * Math.abs(Math.sin(phase * (2.6 + i * 0.85) + i * 1.2));
          targetBands[i] = Math.min(1, Math.max(b * 1.25, s));
        }
      } else if (isListening) {
        const live = Math.max(0, energy.level);
        const idleBreath = prefersReducedMotion
          ? 0.08
          : 0.1 + 0.06 * Math.sin(phase * 1.8);
        targetLevel = Math.min(1, Math.max(live * 1.35, idleBreath));
        for (let i = 0; i < 4; i++) {
          const b = energy.bands[i] ?? 0;
          const s = prefersReducedMotion
            ? 0.08
            : 0.09 + 0.06 * Math.sin(phase * 1.9 + i * 0.9);
          targetBands[i] = Math.min(1, Math.max(b * 1.4, s));
        }
      } else if (isThinking) {
        targetLevel = prefersReducedMotion ? 0.18 : 0.2 + 0.1 * Math.sin(phase * 3.2);
        for (let i = 0; i < 4; i++) {
          targetBands[i] = prefersReducedMotion
            ? 0.18
            : 0.18 + 0.16 * Math.sin(phase * 3.6 + i * 0.9);
        }
      } else {
        targetLevel = 0.03;
        for (let i = 0; i < 4; i++) {
          targetBands[i] = 0.03;
        }
      }

      const lerpFactor = Math.min(1, dt * (targetLevel > smoothLevel ? 14 : 6.5));
      smoothLevel += (targetLevel - smoothLevel) * lerpFactor;
      for (let i = 0; i < 4; i++) {
        smoothBands[i] += (targetBands[i] - smoothBands[i]) * lerpFactor;
      }

      if (!prefersReducedMotion) {
        phase += dt * (isSpeaking ? 2.4 : isThinking ? 1.8 : isListening ? 1.25 : 0.5);
      }

      const muted = !micActive && !isSpeaking && !isThinking;
      const orbScale = 1 + smoothLevel * 0.14;
      const radius = baseRadius * orbScale;

      // Soft outer green ambient halo (strictly P.I emerald green, no blue)
      const haloRadius = radius * (1.55 + smoothLevel * 0.35);
      const halo = ctx.createRadialGradient(cx, cy, radius * 0.45, cx, cy, haloRadius);
      halo.addColorStop(0, muted ? "rgba(16, 185, 129, 0.12)" : `rgba(16, 185, 129, ${0.26 + smoothLevel * 0.22})`);
      halo.addColorStop(0.55, muted ? "rgba(5, 150, 105, 0.05)" : `rgba(5, 150, 105, ${0.12 + smoothLevel * 0.1})`);
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      // Organic outer voice-reactive ring wave
      if (!muted) {
        ctx.save();
        ctx.beginPath();
        const segments = 96;
        for (let i = 0; i <= segments; i++) {
          const angle = (i / segments) * Math.PI * 2;
          const b0 = smoothBands[0];
          const b1 = smoothBands[1];
          const b2 = smoothBands[2];
          const b3 = smoothBands[3];
          const wave =
            Math.sin(angle * 3 + phase * 1.9) * (b0 * 9) +
            Math.cos(angle * 5 - phase * 2.5) * (b1 * 7) +
            Math.sin(angle * 7 + phase * 3.1) * (b2 * 5) +
            Math.cos(angle * 9 - phase * 2.2) * (b3 * 3.5);
          const rr = radius * 1.07 + wave;
          const x = cx + Math.cos(angle) * rr;
          const y = cy + Math.sin(angle) * rr;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = isSpeaking
          ? "rgba(110, 231, 183, 0.52)"
          : "rgba(52, 211, 153, 0.38)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // Main deformed green sphere silhouette
      ctx.save();
      ctx.beginPath();
      const spherePoints = 96;
      for (let i = 0; i <= spherePoints; i++) {
        const angle = (i / spherePoints) * Math.PI * 2;
        const deform =
          muted
            ? 0
            : Math.sin(angle * 3 - phase * 1.6) * (smoothBands[0] * 6.5) +
              Math.cos(angle * 4 + phase * 2.1) * (smoothBands[1] * 5.2) +
              Math.sin(angle * 6 - phase * 2.7) * (smoothBands[2] * 3.4);
        const rr = radius + deform;
        const x = cx + Math.cos(angle) * rr;
        const y = cy + Math.sin(angle) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();

      const sphereGrad = ctx.createRadialGradient(
        cx - radius * 0.28,
        cy - radius * 0.32,
        radius * 0.08,
        cx,
        cy,
        radius * 1.1
      );
      if (muted) {
        sphereGrad.addColorStop(0, "#10b981");
        sphereGrad.addColorStop(0.45, "#065f46");
        sphereGrad.addColorStop(1, "#022c22");
      } else if (isSpeaking) {
        sphereGrad.addColorStop(0, "#d1fae5");
        sphereGrad.addColorStop(0.28, "#34d399");
        sphereGrad.addColorStop(0.68, "#10b981");
        sphereGrad.addColorStop(1, "#047857");
      } else {
        sphereGrad.addColorStop(0, "#a7f3d0");
        sphereGrad.addColorStop(0.32, "#34d399");
        sphereGrad.addColorStop(0.72, "#059669");
        sphereGrad.addColorStop(1, "#064e3b");
      }
      ctx.fillStyle = sphereGrad;
      ctx.fill();

      // Clip inside the green sphere to draw equalizer bars
      ctx.clip();

      // Soft inner shimmer
      const shimmer = ctx.createRadialGradient(
        cx,
        cy + radius * 0.38,
        radius * 0.05,
        cx,
        cy + radius * 0.15,
        radius * 0.9
      );
      shimmer.addColorStop(0, `rgba(255, 255, 255, ${muted ? 0.05 : 0.16 + smoothLevel * 0.18})`);
      shimmer.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = shimmer;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      // Voice-reactive vertical equalizer bars inside the sphere
      const totalBarSpan = radius * 1.28;
      const step = totalBarSpan / BAR_COUNT;
      const barWidth = Math.max(2.2, step * 0.48);
      const startX = cx - totalBarSpan / 2 + step / 2;

      for (let i = 0; i < BAR_COUNT; i++) {
        const norm = (i / (BAR_COUNT - 1)) * 2 - 1; // -1 .. 1
        const envelope = Math.max(0.18, Math.cos(norm * Math.PI * 0.5));
        const bandIdx = Math.min(3, Math.floor((Math.abs(norm) * 3.99)));
        const bandVal = smoothBands[bandIdx];
        const harmonic = prefersReducedMotion
          ? 0.55
          : 0.45 + 0.55 * Math.abs(Math.sin(phase * (2.2 + (i % 5) * 0.45) + i * 0.55));
        const minH = radius * 0.09 * envelope;
        const maxH = radius * 0.88 * envelope;
        const barH = muted
          ? minH * 0.9
          : minH + (maxH - minH) * Math.min(1, bandVal * (0.65 + harmonic * 0.55));

        const x = startX + i * step - barWidth / 2;
        const y = cy - barH / 2;
        ctx.fillStyle = muted
          ? "rgba(209, 250, 229, 0.25)"
          : isSpeaking
          ? `rgba(255, 255, 255, ${0.42 + envelope * 0.45})`
          : `rgba(236, 253, 245, ${0.32 + envelope * 0.42})`;
        const cornerR = barWidth / 2;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, cornerR);
        ctx.fill();
      }

      ctx.restore();

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [energyRef]);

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

  return (
    <div className="fixed inset-0 z-40 bg-black flex flex-col justify-between">
      {screenMode === "live" && (
        <video
          ref={screenVideoRef}
          autoPlay
          playsInline
          muted
          className="hidden"
        />
      )}

      {/* Minimal top spacer — no menu, sliders, or snowflake icons */}
      <div className="h-8 shrink-0" aria-hidden="true" />

      {/* Center: Big round P.I green voice-reactive equalizer sphere */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 select-none min-h-0">
        <div className="w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center">
          <canvas
            ref={canvasRef}
            aria-label={`Philos Live voice equalizer — ${statusLabel}`}
            className="w-full h-full block"
          />
        </div>

        <p className="mt-4 text-sm font-medium tracking-wide text-emerald-300/90">
          {statusLabel}
        </p>

        {heardHint && (
          <p className="mt-2 text-xs text-zinc-400 text-center max-w-sm truncate">
            {heardHint}
          </p>
        )}

        {errorMsg && (
          <p
            role="alert"
            className="mt-3 px-4 py-2 rounded-2xl bg-rose-950/60 border border-rose-500/35 text-xs text-rose-200 text-center max-w-sm"
          >
            {errorMsg}
          </p>
        )}
      </div>

      {/* Bottom: Rounded ChatGPT-style box with +, Ask P.I., mic mute, and white round X */}
      <div className="w-full max-w-3xl mx-auto px-3 sm:px-4 pb-safe pb-4 shrink-0">
        {(screenMode !== "off" || uploadedScreen || attachedDocument || attachedWebpageUrl) && (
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
                  void onSaveUserPhoto(file, userPhoto?.name || "Goutam");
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
