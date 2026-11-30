import { useCallback, useEffect, useRef, useState } from "react";
import { Brain, Mic, ShieldCheck, SlidersHorizontal, Smartphone } from "lucide-react";
import { AssistantView } from "./components/AssistantView";
import { MemoryVault } from "./components/MemoryVault";
import { PhoneAppsHub } from "./components/PhoneAppsHub";
import { SettingsView } from "./components/SettingsView";
import { AndroidSetupGuide } from "./components/AndroidSetupGuide";
import { QrScannerModal } from "./components/QrScannerModal";
import { HUD_PALETTE_META, resolveHudPalettePhase } from "./utils/hudTheme";
import {
  compareVoiceprints,
  extractVoiceFingerprintFromBlob,
  extractVoiceFingerprintFromPcm,
} from "./utils/voicePrint";
import {
  isSilentMicSupported,
  startSilentMicListener,
  uint8ArrayToBase64,
  type SilentMicController,
  type SilentMicUtterance,
} from "./utils/silentMic";
import type {
  AppTab,
  ChatMessage,
  HudPalettePhase,
  MemoryItem,
  PeeSettings,
  PeeStateResponse,
  PeeStatus,
  PhoneAction,
  VoiceEmotion,
} from "./types/pee";

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
}

declare global {
  interface Navigator {
    getBattery?: () => Promise<BatteryManagerLike>;
  }
}

const SHUSH_KEYWORD_RE =
  /\b(shush+|shh+|hush+|quiet|be quiet|shut up|silence|stop talking|stop speaking|pause)\b|चुप(?:\s+हो(?:\s+जाओ?)?)?|शांत(?:\s+हो)?|बोलना\s+बंद/i;
const RESUME_KEYWORD_RE =
  /\b(resume|unpause|continue|wake up|start talking|unmute|talk again)\b|फिर\s+से\s+बोल|बोलो\s+पी|सुनो\s+पी/i;

const NAV_ITEMS: { id: AppTab; label: string; shortLabel?: string; icon: typeof Mic }[] = [
  { id: "assistant", label: "Assistant", icon: Mic },
  { id: "memory", label: "Memory", icon: Brain },
  { id: "apps", label: "Phone Apps", shortLabel: "Apps", icon: Smartphone },
  { id: "settings", label: "Settings", icon: SlidersHorizontal },
  { id: "android", label: "Android Setup", shortLabel: "Android", icon: ShieldCheck },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("assistant");
  const [isOn, setIsOn] = useState(false);
  const [status, setStatus] = useState<PeeStatus>("off");
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingMessage, setStreamingMessage] = useState<ChatMessage | null>(null);
  const [actionLogs, setActionLogs] = useState<PhoneAction[]>([]);
  const [settings, setSettings] = useState<PeeSettings>({
    voiceName: "Fenrir",
    banterLevel: "playful",
    banterIntensity: 70,
    continuousListen: true,
    alwaysOnMic: true,
    unlimitedTalk: true,
    lowPowerMode: "auto",
    language: "hi",
    ttsProvider: "gemini",
    voiceEmotion: "auto",
    hudPaletteMode: "auto",
    announceIncomingMsgs: true,
    autoReplyEnabled: false,
  });
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [isCharging, setIsCharging] = useState(false);
  const [hudPhase, setHudPhase] = useState<HudPalettePhase>(() =>
    resolveHudPalettePhase("auto")
  );
  const [elevenLabsAvailable, setElevenLabsAvailable] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isRecordingFallback, setIsRecordingFallback] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<{
    kind: "verified" | "rejected";
    text: string;
  } | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [screenMode, setScreenMode] = useState<"off" | "live" | "hud">("off");
  const [uploadedScreen, setUploadedScreen] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);
  const [attachedDocument, setAttachedDocument] = useState<{
    name: string;
    text: string;
  } | null>(null);
  const [attachedWebpageUrl, setAttachedWebpageUrl] = useState<string | null>(null);

  const isLowPowerActive =
    settings.lowPowerMode === "on" ||
    (settings.lowPowerMode !== "off" &&
      !isCharging &&
      batteryLevel !== null &&
      batteryLevel <= 20);
  const unlimitedTalkEnabled =
    settings.unlimitedTalk ?? settings.continuousListen ?? true;
  const alwaysOnMicEnabled = settings.alwaysOnMic ?? true;

  const isOnRef = useRef(false);
  const statusRef = useRef<PeeStatus>("off");
  const isPausedRef = useRef(false);
  const alwaysOnMicRef = useRef(true);
  const unlimitedTalkRef = useRef(true);
  const manualMicPausedRef = useRef(false);
  const micBlockedRef = useRef(false);
  const micRestartTimerRef = useRef<number | null>(null);
  const lastInterruptAtRef = useRef(0);
  const lowBatteryNotifiedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const silentMicRef = useRef<SilentMicController | null>(null);
  const silentMicSeqRef = useRef(0);
  const utteranceInFlightRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const deltaRafRef = useRef<number | null>(null);
  const pendingDeltaRef = useRef<{ id: string; text: string } | null>(null);
  const voiceLockEnabledRef = useRef(false);
  const voiceLockStrictnessRef = useRef<PeeSettings["voiceLockStrictness"]>("balanced");
  const voiceProfileRef = useRef<PeeSettings["voiceProfile"]>(null);
  const voiceNoticeTimerRef = useRef<number | null>(null);
  const fallbackVadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    isOnRef.current = isOn;
  }, [isOn]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    alwaysOnMicRef.current = alwaysOnMicEnabled;
  }, [alwaysOnMicEnabled]);

  useEffect(() => {
    unlimitedTalkRef.current = unlimitedTalkEnabled;
  }, [unlimitedTalkEnabled]);

  useEffect(() => {
    voiceLockEnabledRef.current = Boolean(settings.voiceLockEnabled);
    voiceLockStrictnessRef.current = settings.voiceLockStrictness || "balanced";
    voiceProfileRef.current = settings.voiceProfile || null;
  }, [settings.voiceLockEnabled, settings.voiceLockStrictness, settings.voiceProfile]);

  const showVoiceNotice = useCallback(
    (kind: "verified" | "rejected", text: string) => {
      setVoiceNotice({ kind, text });
      if (voiceNoticeTimerRef.current !== null) {
        window.clearTimeout(voiceNoticeTimerRef.current);
      }
      voiceNoticeTimerRef.current = window.setTimeout(() => {
        voiceNoticeTimerRef.current = null;
        setVoiceNotice(null);
      }, 3600);
    },
    []
  );

  useEffect(() => {
    const updatePhase = () => {
      const nextPhase = resolveHudPalettePhase(
        settings.hudPaletteMode || "auto",
        new Date(),
        settings.timezone
      );
      setHudPhase(nextPhase);
      document.documentElement.dataset.hudPalette = nextPhase;
    };
    updatePhase();
    const intervalMs = isLowPowerActive ? 120_000 : 30_000;
    const id = window.setInterval(updatePhase, intervalMs);
    return () => window.clearInterval(id);
  }, [isLowPowerActive, settings.hudPaletteMode, settings.timezone]);

  // Initial state load
  useEffect(() => {
    fetch("/api/pee/state")
      .then((res) => res.json())
      .then((data: PeeStateResponse) => {
        if (Array.isArray(data.memories)) setMemories(data.memories);
        if (Array.isArray(data.messages)) setMessages(data.messages);
        if (Array.isArray(data.actionLogs)) setActionLogs(data.actionLogs);
        if (data.settings) setSettings(data.settings);
        setElevenLabsAvailable(Boolean(data.elevenLabsAvailable));
      })
      .catch(() => {
        setErrorMsg("Could not connect to P.I backend.");
      });
  }, []);

  const audioUrlRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const pcmEndTimerRef = useRef<number | null>(null);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === "undefined") return null;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new Ctx({
        sampleRate: 24000,
        latencyHint: "interactive",
      });
    }
    if (audioCtxRef.current.state === "suspended") {
      void audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  const unlockAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    const audio = audioRef.current;
    // Tiny 44-byte silent WAV to unlock mobile browser audio playback on user tap
    if (!audio.src) {
      audio.src =
        "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";
      audio.play().catch(() => {
        // ignore if already unlocked or interrupted
      });
    }
    ensureAudioContext();
  }, [ensureAudioContext]);

  const browserVoicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const speechSeqRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      try {
        browserVoicesRef.current = window.speechSynthesis.getVoices();
      } catch {
        // ignore voice enumeration errors
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
    };
  }, []);

  const pickPreferredMaleVoice = useCallback(
    (voices: SpeechSynthesisVoice[], targetLang: string): { voice: SpeechSynthesisVoice | null; isMale: boolean } => {
      if (!voices || voices.length === 0) {
        return { voice: null, isMale: false };
      }
      const maleRe =
        /\b(madhur|hemant|prabhat|ravi|rishi|neel|arjun|kabir|dev|daniel|david|mark|alex|fred|george|james|ryan|thomas|guy|male|man)\b|पुरुष/i;
      const femaleRe =
        /\b(swara|lekha|heera|kalpana|zira|samantha|veena|kanya|priya|ananya|aria|jenny|susan|karen|female|woman)\b|महिला/i;

      let bestVoice: SpeechSynthesisVoice | null = null;
      let bestScore = -999;
      let bestIsMale = false;

      const wantHindi = targetLang.toLowerCase().startsWith("hi");

      for (const v of voices) {
        const lang = (v.lang || "").toLowerCase().replace("_", "-");
        const name = v.name || "";
        const isMale = maleRe.test(name) && !femaleRe.test(name);
        const isFemale = femaleRe.test(name);

        let score = 0;
        if (wantHindi) {
          if (lang === "hi-in") score += 60;
          else if (lang.startsWith("hi")) score += 48;
          else if (lang === "en-in") score += 22;
        } else {
          if (lang === "en-in") score += 55;
          else if (lang.startsWith("en")) score += 45;
          else if (lang === "hi-in") score += 25;
        }

        if (isMale) score += 35;
        else if (!isFemale) score += 10;
        else score -= 25;

        if (v.localService) score += 3;

        if (score > bestScore) {
          bestScore = score;
          bestVoice = v;
          bestIsMale = isMale;
        }
      }

      return { voice: bestVoice, isMale: bestIsMale };
    },
    []
  );

  const stopSpeechOutput = useCallback(() => {
    speechSeqRef.current += 1;
    if (pcmEndTimerRef.current !== null) {
      window.clearTimeout(pcmEndTimerRef.current);
      pcmEndTimerRef.current = null;
    }
    for (const src of activeSourcesRef.current) {
      src.onended = null;
      try {
        src.stop();
      } catch {
        // ignore already stopped
      }
    }
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speechSynthesis cancel errors
      }
    }
  }, []);

  const speakWithBrowserFallback = useCallback(
    async (text: string): Promise<boolean> => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        return false;
      }
      const cleanText = text.replace(/[*_`#]/g, "").trim();
      if (!cleanText || isPausedRef.current) {
        return false;
      }

      // Stop any previous audio or utterance before starting the new one
      stopSpeechOutput();
      if (isPausedRef.current) return false;

      const mySeq = speechSeqRef.current;
      const synth = window.speechSynthesis;
      const voices =
        browserVoicesRef.current.length > 0
          ? browserVoicesRef.current
          : synth.getVoices();
      if (voices.length > 0) {
        browserVoicesRef.current = voices;
      }

      // Keep hi-IN for Hindi mode or any Devanagari text (and default hi-IN per user spec)
      const targetLang =
        settings.language === "en" && !/[\u0900-\u097F]/.test(cleanText)
          ? "en-IN"
          : "hi-IN";
      const { voice, isMale } = pickPreferredMaleVoice(voices, targetLang);

      setErrorMsg(null);
      setStatus("speaking");

      return await new Promise<boolean>((resolve) => {
        try {
          const utterance = new SpeechSynthesisUtterance(cleanText);
          utterance.lang = targetLang;
          if (voice) {
            utterance.voice = voice;
          }
          // Normal speaking speed, natural male pitch
          utterance.rate = 1.0;
          utterance.pitch = isMale ? 0.96 : 0.9;
          utterance.volume = 1.0;

          let settled = false;
          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            if (speechSeqRef.current === mySeq && isOnRef.current && !isPausedRef.current) {
              setStatus("idle");
              resumeUnlimitedListeningRef.current();
            }
            resolve(ok);
          };

          utterance.onend = () => finish(true);
          utterance.onerror = (ev) => {
            // Interrupted/canceled by newer speech is not a failure
            if (ev.error === "interrupted" || ev.error === "canceled") {
              finish(true);
            } else {
              finish(false);
            }
          };

          synth.speak(utterance);
        } catch {
          resolve(false);
        }
      });
    },
    [pickPreferredMaleVoice, settings.language, stopSpeechOutput]
  );

  const enqueuePcmChunks = useCallback(
    (pcmBase64List: string[]) => {
      if (pcmBase64List.length === 0 || isPausedRef.current) return;
      const ctx = ensureAudioContext();
      if (!ctx) return;

      // Decode one or multiple same-packet PCM16 chunks into a single contiguous buffer
      let totalSamples = 0;
      const decodedSlices: Int16Array[] = [];
      for (let c = 0; c < pcmBase64List.length; c++) {
        const binary = atob(pcmBase64List[c]);
        const usableBytes = binary.length & ~1;
        if (usableBytes <= 0) continue;
        const bytes = new Uint8Array(usableBytes);
        for (let i = 0; i < usableBytes; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const int16 = new Int16Array(bytes.buffer, 0, usableBytes >> 1);
        decodedSlices.push(int16);
        totalSamples += int16.length;
      }

      if (totalSamples === 0) return;

      const buffer = ctx.createBuffer(1, totalSamples, 24000);
      const channel = buffer.getChannelData(0);
      let offset = 0;
      const inv32768 = 1 / 32768;
      for (let s = 0; s < decodedSlices.length; s++) {
        const slice = decodedSlices[s];
        for (let i = 0; i < slice.length; i++) {
          channel[offset + i] = slice[i] * inv32768;
        }
        offset += slice.length;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      const leadIn = nextPlayTimeRef.current === 0 ? 0.03 : 0.01;
      const startAt = Math.max(ctx.currentTime + leadIn, nextPlayTimeRef.current);
      source.start(startAt);
      nextPlayTimeRef.current = startAt + buffer.duration;
      activeSourcesRef.current.add(source);
      source.onended = () => {
        activeSourcesRef.current.delete(source);
      };
    },
    [ensureAudioContext]
  );

  const resumeUnlimitedListeningRef = useRef<() => void>(() => {});

  const finishPcmStream = useCallback((warningMessage?: string | null) => {
    if (warningMessage) {
      setErrorMsg(warningMessage);
    }
    if (isPausedRef.current) {
      return;
    }
    const ctx = audioCtxRef.current;
    const remainingMs = ctx
      ? Math.max(0, (nextPlayTimeRef.current - ctx.currentTime) * 1000)
      : 0;
    if (pcmEndTimerRef.current !== null) {
      window.clearTimeout(pcmEndTimerRef.current);
    }
    if (remainingMs <= 30) {
      if (isOnRef.current && !isPausedRef.current) {
        setStatus("idle");
        resumeUnlimitedListeningRef.current();
      }
      return;
    }
    pcmEndTimerRef.current = window.setTimeout(() => {
      pcmEndTimerRef.current = null;
      if (isOnRef.current && !isPausedRef.current) {
        setStatus("idle");
        resumeUnlimitedListeningRef.current();
      }
    }, remainingMs + 40);
  }, []);

  const playMaleAudio = useCallback(
    async (
      text: string,
      preloadedBase64?: string | null,
      preloadedMimeType?: string | null,
      emotion?: VoiceEmotion,
      options?: { allowFetch?: boolean; warningMessage?: string | null }
    ) => {
      if (isPausedRef.current) return;
      if (!isOnRef.current && !preloadedBase64 && !options?.allowFetch) return;
      stopSpeechOutput();
      const callSeq = speechSeqRef.current;

      let base64 = preloadedBase64 ?? null;
      let mimeType = preloadedMimeType || "audio/wav";

      if (!base64 && !options?.allowFetch) {
        // Gemini/ElevenLabs TTS failed or hit quota: automatically speak with browser speechSynthesis
        const spokeWithFallback = await speakWithBrowserFallback(text);
        if (!spokeWithFallback) {
          if (options?.warningMessage) {
            setErrorMsg(options.warningMessage);
          }
          if (speechSeqRef.current === callSeq && isOnRef.current && !isPausedRef.current) {
            setStatus("idle");
            resumeUnlimitedListeningRef.current();
          }
        }
        return;
      }

      if (isPausedRef.current) return;
      setStatus("speaking");
      let usedFallback = false;

      try {
        if (!base64 && options?.allowFetch) {
          const res = await fetch("/api/pee/speak", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text,
              voiceName: settings.voiceName,
              emotion,
            }),
          });
          const payload = (await res.json()) as {
            audioBase64?: string;
            mimeType?: string;
            error?: string;
          };
          if (!res.ok) {
            throw new Error(payload.error || "Voice synthesis failed.");
          }
          base64 = payload.audioBase64 ?? null;
          if (payload.mimeType) mimeType = payload.mimeType;
        }

        if (!base64) {
          throw new Error("Voice audio was empty.");
        }

        if (speechSeqRef.current !== callSeq || isPausedRef.current) {
          return;
        }

        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const audioBlob = new Blob([bytes], { type: mimeType });
        const blobUrl = URL.createObjectURL(audioBlob);
        audioUrlRef.current = blobUrl;

        await new Promise<void>((resolve, reject) => {
          if (!audioRef.current) {
            audioRef.current = new Audio();
          }
          const audio = audioRef.current;
          audio.src = blobUrl;
          audio.onended = () => {
            if (audioUrlRef.current === blobUrl) {
              URL.revokeObjectURL(blobUrl);
              audioUrlRef.current = null;
            }
            resolve();
          };
          audio.onerror = () => reject(new Error("Audio playback failed."));
          audio.play().catch(() => {
            reject(
              new Error(
                "Tap Play voice on P.I's message to hear the male voice."
              )
            );
          });
        });
      } catch (err) {
        if (speechSeqRef.current !== callSeq || isPausedRef.current) {
          return;
        }
        usedFallback = true;
        // Fallback to browser speechSynthesis without displaying red error when fallback succeeds
        const spokeWithFallback = await speakWithBrowserFallback(text);
        if (!spokeWithFallback) {
          const msg =
            err instanceof Error
              ? err.message
              : "Could not play P.I's voice right now.";
          setErrorMsg(msg);
          if (isOnRef.current && !isPausedRef.current) {
            setStatus("idle");
            resumeUnlimitedListeningRef.current();
          }
        }
      } finally {
        if (
          !usedFallback &&
          speechSeqRef.current === callSeq &&
          isOnRef.current &&
          !isPausedRef.current
        ) {
          setStatus("idle");
          resumeUnlimitedListeningRef.current();
        }
      }
    },
    [settings.voiceName, speakWithBrowserFallback, stopSpeechOutput]
  );

  const stopScreenShare = useCallback(() => {
    if (screenStream) {
      screenStream.getTracks().forEach((t) => t.stop());
    }
    setScreenStream(null);
    setScreenMode("off");
  }, [screenStream]);

  const handleToggleScreenShare = useCallback(async () => {
    setErrorMsg(null);
    if (screenMode === "live" || screenMode === "hud") {
      stopScreenShare();
      return;
    }

    if (
      typeof navigator !== "undefined" &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getDisplayMedia === "function"
    ) {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 5, max: 15 } },
          audio: false,
        });
        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack) {
          videoTrack.onended = () => {
            setScreenStream(null);
            setScreenMode("off");
          };
        }
        setScreenStream(stream);
        setScreenMode("live");
        return;
      } catch {
        // Fallback to live on-screen clock/calendar vision HUD on mobile or restricted iframes
      }
    }

    setScreenMode("hud");
  }, [screenMode, stopScreenShare]);

  const handleSelectScreenImage = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const [meta, base64] = dataUrl.split(",");
      if (!base64) return;
      const mimeMatch = meta?.match(/data:([^;]+);/);
      setUploadedScreen({
        base64,
        mimeType: mimeMatch?.[1] || "image/jpeg",
        previewUrl: dataUrl,
      });
    };
    reader.readAsDataURL(file);
  }, []);

  const handleClearUploadedScreen = useCallback(() => {
    setUploadedScreen(null);
  }, []);

  const handleSelectDocumentFile = useCallback((file: File) => {
    if (file.size > 512 * 1024) {
      setErrorMsg("Document size limit is 512 KB for safe reading.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || "").trim();
      if (!content) {
        setErrorMsg("Selected document has no readable text.");
        return;
      }
      setErrorMsg(null);
      setAttachedWebpageUrl(null);
      setAttachedDocument({
        name: file.name || "Document",
        text: content.slice(0, 40000),
      });
    };
    reader.readAsText(file);
  }, []);

  const handleClearAttachedExternal = useCallback(() => {
    setAttachedDocument(null);
    setAttachedWebpageUrl(null);
  }, []);

  const captureCurrentScreenFrame = useCallback((): {
    base64: string;
    mimeType: string;
  } | null => {
    if (uploadedScreen) {
      return {
        base64: uploadedScreen.base64,
        mimeType: uploadedScreen.mimeType,
      };
    }

    if (
      screenMode === "live" &&
      screenVideoRef.current &&
      screenVideoRef.current.readyState >= 2 &&
      screenVideoRef.current.videoWidth > 0
    ) {
      const video = screenVideoRef.current;
      const maxWidth = 960;
      const scale = Math.min(1, maxWidth / video.videoWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const jpegQuality = isLowPowerActive ? 0.5 : 0.65;
        const dataUrl = canvas.toDataURL("image/jpeg", jpegQuality);
        const base64 = dataUrl.split(",")[1];
        if (base64) {
          return { base64, mimeType: "image/jpeg" };
        }
      }
    }

    if (screenMode === "hud") {
      const now = new Date();
      const canvas = document.createElement("canvas");
      canvas.width = 960;
      canvas.height = 540;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        const palette = HUD_PALETTE_META[hudPhase];
        ctx.fillStyle = palette.bgHex;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = palette.borderHex;
        ctx.lineWidth = 4;
        ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        const timeStr = now.toLocaleTimeString("en-IN", {
          timeZone: tz,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        });
        const weekdayStr = now.toLocaleDateString("en-IN", {
          timeZone: tz,
          weekday: "long",
        });
        const dateStr = now.toLocaleDateString("en-IN", {
          timeZone: tz,
          day: "numeric",
          month: "long",
          year: "numeric",
        });

        ctx.fillStyle = palette.textAccentHex;
        ctx.font = "600 26px sans-serif";
        ctx.fillText("P.I — PERSONAL INTELLIGENCE · GOUTAM'S SCREEN VIEW", 56, 86);

        ctx.fillStyle = "#FFFFFF";
        ctx.font = "700 84px monospace";
        ctx.fillText(timeStr, 56, 215);

        ctx.fillStyle = "#E2E8F0";
        ctx.font = "600 40px sans-serif";
        ctx.fillText(`${weekdayStr}, ${dateStr}`, 56, 295);

        ctx.fillStyle = "#94A3B8";
        ctx.font = "500 24px monospace";
        ctx.fillText(`Timezone: ${tz} · HUD: ${palette.label} (${palette.tone})`, 56, 365);

        const dataUrl = canvas.toDataURL("image/jpeg", isLowPowerActive ? 0.6 : 0.8);
        const base64 = dataUrl.split(",")[1];
        if (base64) {
          return { base64, mimeType: "image/jpeg" };
        }
      }
    }

    return null;
  }, [hudPhase, isLowPowerActive, screenMode, uploadedScreen]);

  const stopListening = useCallback(() => {
    silentMicSeqRef.current += 1;
    if (micRestartTimerRef.current !== null) {
      window.clearTimeout(micRestartTimerRef.current);
      micRestartTimerRef.current = null;
    }
    if (fallbackVadTimerRef.current !== null) {
      window.clearInterval(fallbackVadTimerRef.current);
      fallbackVadTimerRef.current = null;
    }
    if (silentMicRef.current) {
      silentMicRef.current.stop();
      silentMicRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsListening(false);
    setIsRecordingFallback(false);
  }, []);

  const scheduleStreamingDelta = useCallback((peeMessageId: string, text: string) => {
    pendingDeltaRef.current = { id: peeMessageId, text };
    if (deltaRafRef.current !== null) return;
    deltaRafRef.current = window.requestAnimationFrame(() => {
      deltaRafRef.current = null;
      const latest = pendingDeltaRef.current;
      if (!latest) return;
      setStreamingMessage((prev) =>
        prev && prev.id === latest.id
          ? { ...prev, text: latest.text }
          : {
              id: latest.id,
              role: "pee",
              text: latest.text,
              timestamp: new Date().toISOString(),
            }
      );
    });
  }, []);

  const clearStreamingDraft = useCallback(() => {
    if (deltaRafRef.current !== null) {
      window.cancelAnimationFrame(deltaRafRef.current);
      deltaRafRef.current = null;
    }
    pendingDeltaRef.current = null;
    setStreamingMessage(null);
  }, []);

  const readNdjsonStream = useCallback(
    async (
      res: Response,
      handlers: {
        onAudioBatch: (chunks: string[]) => void;
        onEvent: (event: Record<string, unknown>) => Promise<void> | void;
      }
    ) => {
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("ndjson") || !res.body) {
        const data = (await res.json()) as Record<string, unknown>;
        await handlers.onEvent({ type: "single", ...data });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (value) {
          buffer += decoder.decode(value, { stream: !done });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          const audioBatch: string[] = [];
          const otherEvents: Record<string, unknown>[] = [];
          for (let i = 0; i < lines.length; i++) {
            const trimmed = lines[i].trim();
            if (!trimmed) continue;
            const ev = JSON.parse(trimmed) as Record<string, unknown>;
            if (ev.type === "audio_chunk" && typeof ev.pcmBase64 === "string") {
              audioBatch.push(ev.pcmBase64);
            } else {
              otherEvents.push(ev);
            }
          }

          // Prioritize audio output immediately upon arrival before non-audio UI updates
          if (audioBatch.length > 0) {
            handlers.onAudioBatch(audioBatch);
          }
          for (let i = 0; i < otherEvents.length; i++) {
            await handlers.onEvent(otherEvents[i]);
          }
        }
        if (done) break;
      }
      if (buffer.trim()) {
        const ev = JSON.parse(buffer.trim()) as Record<string, unknown>;
        if (ev.type === "audio_chunk" && typeof ev.pcmBase64 === "string") {
          handlers.onAudioBatch([ev.pcmBase64]);
        } else {
          await handlers.onEvent(ev);
        }
      }
    },
    []
  );

  const haltAndPauseAssistant = useCallback(() => {
    lastInterruptAtRef.current = Date.now();
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    clearStreamingDraft();
    stopSpeechOutput();
    isPausedRef.current = true;
    statusRef.current = "paused";
    setStatus("paused");
    resumeUnlimitedListeningRef.current();
  }, [clearStreamingDraft, stopSpeechOutput]);

  const resumeAssistantFromPause = useCallback(() => {
    lastInterruptAtRef.current = Date.now();
    isPausedRef.current = false;
    manualMicPausedRef.current = false;
    if (!isOnRef.current) {
      setIsOn(true);
      isOnRef.current = true;
    }
    statusRef.current = "idle";
    setStatus("idle");
    resumeUnlimitedListeningRef.current();
  }, []);

  const handleSendMessage = useCallback(
    async (text: string) => {
      const trimmedCommand = text.trim();
      if (SHUSH_KEYWORD_RE.test(trimmedCommand)) {
        haltAndPauseAssistant();
        return;
      }
      if (isPausedRef.current) {
        isPausedRef.current = false;
      }
      setErrorMsg(null);
      unlockAudio();
      stopSpeechOutput();
      clearStreamingDraft();

      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
      }
      const abortController = new AbortController();
      streamAbortRef.current = abortController;

      if (!isOnRef.current) {
        setIsOn(true);
        isOnRef.current = true;
      }
      setStatus("thinking");

      if (/\b(open|start|launch)?\s*(the\s+)?qr(\s+code)?\s*(scanner|scan)?\b|\bscan\s*(the\s+|a\s+|my\s+)?(qr|barcode)\b|qr\s*(स्कैन|खोल|चला)|स्कैनर\s*खोल/i.test(trimmedCommand)) {
        setIsQrScannerOpen(true);
      }

      try {
        const timezone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        const screenFrame = captureCurrentScreenFrame();
        const res = await fetch("/api/pee/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: abortController.signal,
          body: JSON.stringify({
            text,
            timezone,
            screenImageBase64: screenFrame?.base64,
            screenMimeType: screenFrame?.mimeType,
            documentName: attachedDocument?.name,
            documentText: attachedDocument?.text,
            webpageUrl: attachedWebpageUrl || undefined,
            stream: true,
          }),
        });
        if (!res.ok) {
          const errData = (await res.json()) as { error?: string };
          throw new Error(errData.error || "P.I could not reply right now.");
        }

        if (uploadedScreen) {
          setUploadedScreen(null);
        }
        if (attachedDocument) {
          setAttachedDocument(null);
        }
        if (attachedWebpageUrl) {
          setAttachedWebpageUrl(null);
        }

        let latestReplyText = "";
        let startedPcmStream = false;
        let audioFinalized = false;
        await readNdjsonStream(res, {
          onAudioBatch: (chunks) => {
            enqueuePcmChunks(chunks);
            if (!startedPcmStream) {
              startedPcmStream = true;
              setStatus("speaking");
            }
          },
          onEvent: async (ev) => {
            if (ev.type === "error") {
              throw new Error(String(ev.error || "P.I could not reply right now."));
            }
            if (ev.type === "reply_start") {
              const userMessage = ev.userMessage as ChatMessage;
              const peeMessageId = String(ev.peeMessageId);
              setMessages((prev) => [...prev, userMessage]);
              setStreamingMessage({
                id: peeMessageId,
                role: "pee",
                text: "...",
                timestamp: new Date().toISOString(),
              });
            }
            if (ev.type === "delta") {
              const peeMessageId = String(ev.peeMessageId);
              const partialText = String(ev.text || "");
              latestReplyText = partialText;
              scheduleStreamingDelta(peeMessageId, partialText);
            }
            if (ev.type === "reply" || ev.type === "single") {
              const userMessage = ev.userMessage as ChatMessage;
              const peeMessage = ev.peeMessage as ChatMessage;
              latestReplyText = peeMessage.text;
              clearStreamingDraft();
              setMessages((prev) => {
                if (ev.type === "single") {
                  return [...prev, userMessage, peeMessage];
                }
                return [...prev, peeMessage];
              });
              if (peeMessage.qrActionTriggered) {
                setIsQrScannerOpen(true);
              }
              if (Array.isArray(ev.memories)) setMemories(ev.memories as MemoryItem[]);
              if (Array.isArray(ev.actionLogs)) setActionLogs(ev.actionLogs as PhoneAction[]);
              if (ev.settings) setSettings(ev.settings as PeeSettings);
            }
            if (ev.type === "audio_done") {
              audioFinalized = true;
              finishPcmStream(ev.ttsWarning as string | null | undefined);
            }
            if (ev.type === "audio" || ev.type === "single") {
              audioFinalized = true;
              await playMaleAudio(
                latestReplyText,
                ev.audioBase64 as string | null | undefined,
                ev.audioMimeType as string | null | undefined,
                ev.emotion as VoiceEmotion | undefined,
                {
                  allowFetch: false,
                  warningMessage: ev.ttsWarning as string | null | undefined,
                }
              );
            }
          },
        });
        if (!audioFinalized && isOnRef.current) {
          if (startedPcmStream) {
            finishPcmStream();
          } else {
            setStatus("idle");
            resumeUnlimitedListeningRef.current();
          }
        }
      } catch (err) {
        clearStreamingDraft();
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const msg = err instanceof Error ? err.message : "Failed to reach P.I.";
        setErrorMsg(msg);
        setStatus(isOnRef.current ? "idle" : "off");
      }
    },
    [
      attachedDocument,
      attachedWebpageUrl,
      captureCurrentScreenFrame,
      clearStreamingDraft,
      enqueuePcmChunks,
      finishPcmStream,
      haltAndPauseAssistant,
      playMaleAudio,
      readNdjsonStream,
      scheduleStreamingDelta,
      stopSpeechOutput,
      unlockAudio,
      uploadedScreen,
    ]
  );

  const handleQrDecoded = useCallback(
    async (qrText: string) => {
      setIsQrScannerOpen(false);
      setErrorMsg(null);
      unlockAudio();
      stopSpeechOutput();
      clearStreamingDraft();

      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
      }
      const abortController = new AbortController();
      streamAbortRef.current = abortController;

      if (!isOnRef.current) {
        setIsOn(true);
        isOnRef.current = true;
      }
      setStatus("thinking");

      try {
        const timezone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        const res = await fetch("/api/pee/qr-scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: abortController.signal,
          body: JSON.stringify({ qrText, timezone, stream: true }),
        });
        if (!res.ok) {
          const errData = (await res.json()) as { error?: string };
          throw new Error(errData.error || "Could not analyze QR code.");
        }

        let latestReplyText = "";
        let startedPcmStream = false;
        let audioFinalized = false;
        await readNdjsonStream(res, {
          onAudioBatch: (chunks) => {
            enqueuePcmChunks(chunks);
            if (!startedPcmStream) {
              startedPcmStream = true;
              setStatus("speaking");
            }
          },
          onEvent: async (ev) => {
            if (ev.type === "error") {
              throw new Error(String(ev.error || "Could not analyze QR code."));
            }
            if (ev.type === "reply_start") {
              const userMessage = ev.userMessage as ChatMessage;
              const peeMessageId = String(ev.peeMessageId);
              setMessages((prev) => [...prev, userMessage]);
              setStreamingMessage({
                id: peeMessageId,
                role: "pee",
                text: "...",
                timestamp: new Date().toISOString(),
              });
            }
            if (ev.type === "delta") {
              const peeMessageId = String(ev.peeMessageId);
              const partialText = String(ev.text || "");
              latestReplyText = partialText;
              scheduleStreamingDelta(peeMessageId, partialText);
            }
            if (ev.type === "reply" || ev.type === "single") {
              const userMessage = ev.userMessage as ChatMessage;
              const peeMessage = ev.peeMessage as ChatMessage;
              latestReplyText = peeMessage.text;
              clearStreamingDraft();
              setMessages((prev) => {
                if (ev.type === "single") {
                  return [...prev, userMessage, peeMessage];
                }
                return [...prev, peeMessage];
              });
              if (Array.isArray(ev.actionLogs)) setActionLogs(ev.actionLogs as PhoneAction[]);
            }
            if (ev.type === "audio_done") {
              audioFinalized = true;
              finishPcmStream(ev.ttsWarning as string | null | undefined);
            }
            if (ev.type === "audio" || ev.type === "single") {
              audioFinalized = true;
              await playMaleAudio(
                latestReplyText,
                ev.audioBase64 as string | null | undefined,
                ev.audioMimeType as string | null | undefined,
                ev.emotion as VoiceEmotion | undefined,
                {
                  allowFetch: false,
                  warningMessage: ev.ttsWarning as string | null | undefined,
                }
              );
            }
          },
        });
        if (!audioFinalized && isOnRef.current) {
          if (startedPcmStream) {
            finishPcmStream();
          } else {
            setStatus("idle");
            resumeUnlimitedListeningRef.current();
          }
        }
      } catch (err) {
        clearStreamingDraft();
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const msg = err instanceof Error ? err.message : "Failed to analyze QR code.";
        setErrorMsg(msg);
        setStatus(isOnRef.current ? "idle" : "off");
      }
    },
    [
      clearStreamingDraft,
      enqueuePcmChunks,
      finishPcmStream,
      playMaleAudio,
      readNdjsonStream,
      scheduleStreamingDelta,
      stopSpeechOutput,
      unlockAudio,
    ]
  );

  const handleAnnounceIncomingMessage = useCallback(
    async (payload: { sender: string; appName: string; preview?: string }) => {
      setErrorMsg(null);
      unlockAudio();
      if (!isOnRef.current) {
        setIsOn(true);
        isOnRef.current = true;
      }
      setStatus("thinking");

      try {
        const res = await fetch("/api/pee/incoming-message", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, fromBrowser: true }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Could not announce incoming message.");
        }
        if (data.peeMessage) {
          setMessages((prev) => [...prev, data.peeMessage]);
          await playMaleAudio(
            data.peeMessage.text,
            data.audioBase64,
            data.audioMimeType,
            data.emotion,
            { allowFetch: false, warningMessage: data.ttsWarning }
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to announce incoming message.";
        setErrorMsg(msg);
        setStatus(isOnRef.current ? "idle" : "off");
      }
    },
    [playMaleAudio, unlockAudio]
  );

  const handleTriggerLowBatteryAlert = useCallback(
    async (levelOverride?: number) => {
      setErrorMsg(null);
      unlockAudio();
      if (!isOnRef.current) {
        setIsOn(true);
        isOnRef.current = true;
      }
      setStatus("thinking");

      try {
        const timezone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        const res = await fetch("/api/pee/battery-alert", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            level: levelOverride ?? batteryLevel ?? 14,
            isCharging,
            timezone,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Could not send low battery alert.");
        }
        if (data.peeMessage) {
          setMessages((prev) => [...prev, data.peeMessage]);
          await playMaleAudio(
            data.peeMessage.text,
            data.audioBase64,
            data.audioMimeType,
            data.emotion,
            { allowFetch: false, warningMessage: data.ttsWarning }
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to trigger low battery alert.";
        setErrorMsg(msg);
        setStatus(isOnRef.current ? "idle" : "off");
      }
    },
    [batteryLevel, isCharging, playMaleAudio, unlockAudio]
  );

  // Monitor device battery for Low-Power Mode & <15% alert
  useEffect(() => {
    if (typeof navigator === "undefined" || typeof navigator.getBattery !== "function") {
      return;
    }
    let mounted = true;
    let batteryObj: BatteryManagerLike | null = null;

    const syncBattery = () => {
      if (!mounted || !batteryObj) return;
      const pct = Math.round(batteryObj.level * 100);
      const charging = Boolean(batteryObj.charging);
      setBatteryLevel(pct);
      setIsCharging(charging);

      if (charging || pct >= 20) {
        lowBatteryNotifiedRef.current = false;
      } else if (
        pct < 15 &&
        isOnRef.current &&
        !lowBatteryNotifiedRef.current
      ) {
        lowBatteryNotifiedRef.current = true;
        void handleTriggerLowBatteryAlert(pct);
      }
    };

    void navigator
      .getBattery()
      .then((bat) => {
        if (!mounted) return;
        batteryObj = bat;
        syncBattery();
        bat.addEventListener("levelchange", syncBattery);
        bat.addEventListener("chargingchange", syncBattery);
      })
      .catch(() => {
        // Ignore if battery API unavailable
      });

    return () => {
      mounted = false;
      if (batteryObj) {
        batteryObj.removeEventListener("levelchange", syncBattery);
        batteryObj.removeEventListener("chargingchange", syncBattery);
      }
    };
  }, [handleTriggerLowBatteryAlert]);

  useEffect(() => {
    if (!isOn || status === "paused" || !settings.announceIncomingMsgs) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch("/api/pee/notifications/pending");
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          items?: Array<{
            peeMessage: ChatMessage;
            audioBase64?: string | null;
            audioMimeType?: string | null;
            emotion?: VoiceEmotion;
            ttsWarning?: string | null;
          }>;
        };
        if (!data.items || data.items.length === 0 || cancelled) return;
        for (const item of data.items) {
          if (cancelled || isPausedRef.current) break;
          setMessages((prev) => [...prev, item.peeMessage]);
          await playMaleAudio(
            item.peeMessage.text,
            item.audioBase64,
            item.audioMimeType,
            item.emotion,
            { allowFetch: false, warningMessage: item.ttsWarning }
          );
        }
      } catch {
        // ignore transient poll errors
      }
    };
    const pollIntervalMs = isLowPowerActive ? 15_000 : 2_500;
    const id = window.setInterval(() => {
      void poll();
    }, pollIntervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [isLowPowerActive, isOn, playMaleAudio, settings.announceIncomingMsgs, status]);

  const processSilentUtterance = useCallback(
    async (utterance: SilentMicUtterance) => {
      if (manualMicPausedRef.current || micBlockedRef.current) return;
      if (!alwaysOnMicRef.current && !isOnRef.current) return;
      if (utteranceInFlightRef.current) return;
      if (
        statusRef.current === "speaking" ||
        statusRef.current === "waking" ||
        statusRef.current === "thinking"
      ) {
        return;
      }

      if (voiceLockEnabledRef.current && voiceProfileRef.current && !isPausedRef.current) {
        const fp = extractVoiceFingerprintFromPcm(
          utterance.pcm,
          utterance.sampleRate
        );
        if (!fp || fp.voicedFrames < 3) {
          return;
        }
        const cmp = compareVoiceprints(
          fp,
          voiceProfileRef.current,
          voiceLockStrictnessRef.current || "balanced"
        );
        const pct = Math.round(cmp.score * 100);
        if (!cmp.isMatch) {
          showVoiceNotice(
            "rejected",
            `Other voice ignored (${pct}%) · Voice Lock active for Goutam`
          );
          return;
        }
        showVoiceNotice("verified", `Voice verified · Goutam (${pct}%)`);
      }

      utteranceInFlightRef.current = true;
      const wasPaused = isPausedRef.current;
      if (!wasPaused) {
        setStatus("thinking");
      }

      try {
        const buffer = await utterance.wavBlob.arrayBuffer();
        const base64 = uint8ArrayToBase64(new Uint8Array(buffer));
        const res = await fetch("/api/pee/transcribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audioBase64: base64, mimeType: "audio/wav" }),
        });
        const data = (await res.json()) as { text?: string; error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Transcription failed.");
        }

        const transcript = String(data.text || "").trim();
        if (!transcript) {
          if (isPausedRef.current) {
            setStatus("paused");
          } else if (isOnRef.current) {
            setStatus(silentMicRef.current?.isActive() ? "listening" : "idle");
          } else {
            setStatus("off");
          }
          return;
        }

        if (SHUSH_KEYWORD_RE.test(transcript)) {
          haltAndPauseAssistant();
          return;
        }

        if (isPausedRef.current) {
          if (RESUME_KEYWORD_RE.test(transcript)) {
            resumeAssistantFromPause();
          }
          return;
        }

        const keepContinuous =
          alwaysOnMicRef.current || (isOnRef.current && unlimitedTalkRef.current);
        if (!keepContinuous) {
          stopListening();
        }

        await handleSendMessage(transcript);
      } catch (err) {
        if (!isPausedRef.current) {
          const msg =
            err instanceof Error ? err.message : "Could not transcribe audio.";
          setErrorMsg(msg);
          setStatus(isOnRef.current ? "idle" : "off");
        }
      } finally {
        utteranceInFlightRef.current = false;
      }
    },
    [
      haltAndPauseAssistant,
      handleSendMessage,
      resumeAssistantFromPause,
      showVoiceNotice,
      stopListening,
    ]
  );

  // Silent Web Audio listener: captures speech via getUserMedia with zero Android/browser start tone
  const startSilentListening = useCallback(async (): Promise<boolean> => {
    if (!isSilentMicSupported() || micBlockedRef.current) return false;
    if (silentMicRef.current?.isActive()) {
      setIsListening(true);
      if (isOnRef.current && (statusRef.current === "idle" || statusRef.current === "off")) {
        setStatus("listening");
      }
      return true;
    }

    const mySeq = ++silentMicSeqRef.current;
    const controller = await startSilentMicListener({
      shouldPauseCapture: () =>
        utteranceInFlightRef.current ||
        statusRef.current === "speaking" ||
        statusRef.current === "waking" ||
        statusRef.current === "thinking",
      onUtterance: (utterance) => processSilentUtterance(utterance),
      onPermissionDenied: () => {
        micBlockedRef.current = true;
        setIsListening(false);
      },
      onError: () => {
        setIsListening(false);
      },
    });

    if (silentMicSeqRef.current !== mySeq) {
      controller?.stop();
      return false;
    }

    if (!controller) {
      setIsListening(false);
      return false;
    }

    silentMicRef.current = controller;
    setIsListening(true);
    if (isOnRef.current && (statusRef.current === "idle" || statusRef.current === "off")) {
      setStatus("listening");
    }
    return true;
  }, [processSilentUtterance]);

  useEffect(() => {
    resumeUnlimitedListeningRef.current = () => {
      const canListen =
        alwaysOnMicRef.current || (isOnRef.current && unlimitedTalkRef.current);
      if (!canListen || manualMicPausedRef.current || micBlockedRef.current) {
        return;
      }
      if (silentMicRef.current?.isActive()) {
        if (
          isOnRef.current &&
          !isPausedRef.current &&
          (statusRef.current === "idle" || statusRef.current === "off")
        ) {
          setStatus("listening");
        }
        return;
      }
      if (micRestartTimerRef.current !== null) {
        window.clearTimeout(micRestartTimerRef.current);
      }
      micRestartTimerRef.current = window.setTimeout(() => {
        micRestartTimerRef.current = null;
        const stillCanListen =
          alwaysOnMicRef.current || (isOnRef.current && unlimitedTalkRef.current);
        if (stillCanListen && !manualMicPausedRef.current && !micBlockedRef.current) {
          void startSilentListening();
        }
      }, 80);
    };
  }, [startSilentListening]);

  // Always-on microphone: auto-arm silent listening on load / setting enable / first gesture
  useEffect(() => {
    if (!alwaysOnMicEnabled) {
      if (!isOnRef.current) {
        stopListening();
      }
      return;
    }
    let cancelled = false;
    let detachGesture: (() => void) | null = null;
    manualMicPausedRef.current = false;

    if (!silentMicRef.current?.isActive() && !micBlockedRef.current) {
      void startSilentListening().then((started) => {
        if (cancelled || started || micBlockedRef.current) return;
        const armOnGesture = () => {
          if (
            alwaysOnMicRef.current &&
            !manualMicPausedRef.current &&
            !silentMicRef.current?.isActive()
          ) {
            micBlockedRef.current = false;
            void startSilentListening();
          }
          detachGesture?.();
        };
        window.addEventListener("pointerdown", armOnGesture, { passive: true });
        window.addEventListener("keydown", armOnGesture, { passive: true });
        detachGesture = () => {
          window.removeEventListener("pointerdown", armOnGesture);
          window.removeEventListener("keydown", armOnGesture);
          detachGesture = null;
        };
      });
    }

    return () => {
      cancelled = true;
      detachGesture?.();
    };
  }, [alwaysOnMicEnabled, startSilentListening, stopListening]);

  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  const toggleMicFallbackRecorder = useCallback(async () => {
    if (isRecordingFallback && mediaRecorderRef.current) {
      if (fallbackVadTimerRef.current !== null) {
        window.clearInterval(fallbackVadTimerRef.current);
        fallbackVadTimerRef.current = null;
      }
      mediaRecorderRef.current.stop();
      setIsRecordingFallback(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      // Fast silence auto-commit (VAD) so Goutam's voice command triggers quickly without a second tap
      let vadCtx: AudioContext | null = null;
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (Ctx) {
          vadCtx = new Ctx();
          const src = vadCtx.createMediaStreamSource(stream);
          const analyser = vadCtx.createAnalyser();
          analyser.fftSize = 512;
          src.connect(analyser);
          const buf = new Float32Array(analyser.fftSize);
          let speechHeard = false;
          let lastSpeechAt = performance.now();
          const startedAt = performance.now();

          fallbackVadTimerRef.current = window.setInterval(() => {
            if (recorder.state !== "recording") return;
            analyser.getFloatTimeDomainData(buf);
            let sumSq = 0;
            for (let i = 0; i < buf.length; i++) sumSq += buf[i] * buf[i];
            const rms = Math.sqrt(sumSq / buf.length);
            const now = performance.now();
            if (rms > 0.022) {
              speechHeard = true;
              lastSpeechAt = now;
            } else if (speechHeard && now - lastSpeechAt > 580) {
              if (fallbackVadTimerRef.current !== null) {
                window.clearInterval(fallbackVadTimerRef.current);
                fallbackVadTimerRef.current = null;
              }
              recorder.stop();
              setIsRecordingFallback(false);
            } else if (now - startedAt > 9000) {
              if (fallbackVadTimerRef.current !== null) {
                window.clearInterval(fallbackVadTimerRef.current);
                fallbackVadTimerRef.current = null;
              }
              recorder.stop();
              setIsRecordingFallback(false);
            }
          }, 60);
        }
      } catch {
        // VAD optional
      }

      recorder.onstop = async () => {
        if (fallbackVadTimerRef.current !== null) {
          window.clearInterval(fallbackVadTimerRef.current);
          fallbackVadTimerRef.current = null;
        }
        if (vadCtx) {
          void vadCtx.close().catch(() => {
            // ignore
          });
          vadCtx = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (blob.size < 400) {
          setStatus(isOnRef.current ? "idle" : "off");
          return;
        }

        if (voiceLockEnabledRef.current && voiceProfileRef.current) {
          const fp = await extractVoiceFingerprintFromBlob(blob);
          if (fp) {
            const cmp = compareVoiceprints(
              fp,
              voiceProfileRef.current,
              voiceLockStrictnessRef.current || "balanced"
            );
            const pct = Math.round(cmp.score * 100);
            if (!cmp.isMatch) {
              showVoiceNotice(
                "rejected",
                `Other voice ignored (${pct}%) · Voice Lock active for Goutam`
              );
              setStatus(isOnRef.current ? "idle" : "off");
              return;
            }
            showVoiceNotice("verified", `Voice verified · Goutam (${pct}%)`);
          }
        }

        setStatus("thinking");
        try {
          const buffer = await blob.arrayBuffer();
          const base64 = uint8ArrayToBase64(new Uint8Array(buffer));
          const res = await fetch("/api/pee/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audioBase64: base64, mimeType: blob.type }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Transcription failed.");
          if (data.text) {
            await handleSendMessage(data.text);
          } else {
            setStatus(isOnRef.current ? "idle" : "off");
          }
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : "Could not transcribe audio."
          );
          setStatus(isOnRef.current ? "idle" : "off");
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingFallback(true);
      setStatus("listening");
    } catch {
      setErrorMsg(
        "Microphone permission is blocked. Enable mic access in browser settings or type below."
      );
    }
  }, [handleSendMessage, isRecordingFallback, showVoiceNotice]);

  const handleToggleMic = useCallback(async () => {
    setErrorMsg(null);
    micBlockedRef.current = false;
    if (isPausedRef.current) {
      resumeAssistantFromPause();
      return;
    }
    if (!isOnRef.current) {
      setIsOn(true);
      isOnRef.current = true;
    }
    if (isListening || isRecordingFallback) {
      manualMicPausedRef.current = true;
      stopListening();
      setStatus("idle");
      return;
    }
    manualMicPausedRef.current = false;
    const started = await startSilentListening();
    if (!started) {
      if (micBlockedRef.current) {
        setErrorMsg(
          "Microphone permission is blocked. Enable mic access in browser settings or type below."
        );
      } else {
        await toggleMicFallbackRecorder();
      }
    }
  }, [
    isListening,
    isRecordingFallback,
    resumeAssistantFromPause,
    startSilentListening,
    stopListening,
    toggleMicFallbackRecorder,
  ]);

  const acquireBackgroundSession = useCallback(async () => {
    try {
      if ("wakeLock" in navigator) {
        const sentinel = await navigator.wakeLock.request("screen");
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener("release", () => setWakeLockActive(false));
      }
    } catch {
      setWakeLockActive(false);
    }

    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: "P.I (Personal Intelligence) Active",
        artist: "For Goutam · Male Voice",
        album: "Background Voice Mode",
      });
      navigator.mediaSession.setActionHandler("play", () => {
        resumeAssistantFromPause();
        void startSilentListening();
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        haltAndPauseAssistant();
      });
    }
  }, [haltAndPauseAssistant, resumeAssistantFromPause, startSilentListening]);

  // Keep wake lock active across tab visibility switches during unlimited talking sessions
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && isOnRef.current && !wakeLockRef.current) {
        void acquireBackgroundSession();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [acquireBackgroundSession]);

  const releaseBackgroundSession = useCallback(async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // ignore
      }
      wakeLockRef.current = null;
    }
    setWakeLockActive(false);
  }, []);

  const handleTogglePower = useCallback(async () => {
    setErrorMsg(null);

    if (isPausedRef.current) {
      resumeAssistantFromPause();
      return;
    }

    if (isOn) {
      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
        streamAbortRef.current = null;
      }
      isPausedRef.current = false;
      manualMicPausedRef.current = !alwaysOnMicRef.current;
      clearStreamingDraft();
      setIsOn(false);
      isOnRef.current = false;
      setStatus("off");
      stopSpeechOutput();
      if (!alwaysOnMicRef.current) {
        stopListening();
      } else {
        resumeUnlimitedListeningRef.current();
      }
      await releaseBackgroundSession();
      return;
    }

    unlockAudio();
    stopSpeechOutput();
    clearStreamingDraft();
    isPausedRef.current = false;
    manualMicPausedRef.current = false;
    micBlockedRef.current = false;
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
    }
    const abortController = new AbortController();
    streamAbortRef.current = abortController;

    setIsOn(true);
    isOnRef.current = true;
    setStatus("waking");
    void acquireBackgroundSession();

    try {
      const timezone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch("/api/pee/wake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abortController.signal,
        body: JSON.stringify({ timezone, stream: true }),
      });
      if (!res.ok) {
        const errData = (await res.json()) as { error?: string };
        throw new Error(errData.error || "Could not wake P.I.");
      }

      let wakeText = "";
      let startedPcmStream = false;
      await readNdjsonStream(res, {
        onAudioBatch: (chunks) => {
          enqueuePcmChunks(chunks);
          if (!startedPcmStream) {
            startedPcmStream = true;
            setStatus("speaking");
          }
        },
        onEvent: async (ev) => {
          if (ev.type === "error") {
            throw new Error(String(ev.error || "Could not wake P.I."));
          }
          if (ev.type === "reply" || ev.type === "single") {
            const msg = ev.message as ChatMessage;
            wakeText = msg.text;
            setMessages((prev) => [...prev, msg]);
          }
          if (ev.type === "audio_done") {
            finishPcmStream(ev.ttsWarning as string | null | undefined);
          }
          if (ev.type === "audio" || ev.type === "single") {
            await playMaleAudio(
              wakeText,
              ev.audioBase64 as string | null | undefined,
              ev.audioMimeType as string | null | undefined,
              ev.emotion as VoiceEmotion | undefined,
              {
                allowFetch: false,
                warningMessage: ev.ttsWarning as string | null | undefined,
              }
            );
          }
        },
      });

      if (isOnRef.current && (settings.unlimitedTalk ?? settings.continuousListen ?? true)) {
        resumeUnlimitedListeningRef.current();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      const msg = err instanceof Error ? err.message : "Failed to wake P.I.";
      setErrorMsg(msg);
      setStatus("idle");
    }
  }, [
    acquireBackgroundSession,
    clearStreamingDraft,
    enqueuePcmChunks,
    finishPcmStream,
    isOn,
    playMaleAudio,
    readNdjsonStream,
    releaseBackgroundSession,
    settings.continuousListen,
    settings.unlimitedTalk,
    stopListening,
    stopSpeechOutput,
    unlockAudio,
  ]);

  const handleReplayVoice = useCallback(
    (text: string, emotion?: VoiceEmotion) => {
      unlockAudio();
      if (!isOnRef.current) {
        setIsOn(true);
        isOnRef.current = true;
      }
      void playMaleAudio(text, null, null, emotion, { allowFetch: true });
    },
    [playMaleAudio, unlockAudio]
  );

  const handleUpdateSettings = useCallback(async (patch: Partial<PeeSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    const res = await fetch("/api/pee/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.settings) setSettings(data.settings);
    }
  }, []);

  const handleAddMemory = useCallback(
    async (fact: string, category: MemoryItem["category"] | "auto") => {
      const res = await fetch("/api/pee/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fact, category }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.memories)) setMemories(data.memories);
      }
    },
    []
  );

  const handleDeleteMemory = useCallback(async (id: string) => {
    const res = await fetch(`/api/pee/memories/${id}`, { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.memories)) setMemories(data.memories);
    }
  }, []);

  const handleTriggerApp = useCallback(
    async (payload: {
      appName: string;
      actionType: PhoneAction["actionType"];
      targetQuery?: string;
      messageText?: string;
      summary: string;
    }) => {
      const res = await fetch("/api/pee/apps/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.actionLogs)) setActionLogs(data.actionLogs);
      }
    },
    []
  );

  const handleResetChat = useCallback(async () => {
    const res = await fetch("/api/pee/reset-chat", { method: "POST" });
    if (res.ok) {
      setMessages([]);
    }
  }, []);

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--hud-bg)] text-[#F0F3F8] transition-colors duration-500">
      <header className="sticky top-0 z-30 bg-[var(--hud-header)] backdrop-blur-md border-b border-white/8 transition-colors duration-500">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("assistant");
            }}
            className="flex items-baseline gap-2 whitespace-nowrap shrink-0"
          >
            <span className="font-display text-xl font-bold tracking-tight text-white">
              P.I
            </span>
            <span className="hidden sm:inline text-xs text-slate-400">
              Personal Intelligence · "P"
            </span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === item.id
                    ? "text-white underline underline-offset-8 decoration-[var(--hud-accent)] decoration-2"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleResetChat}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[var(--hud-surface-alt)] hover:brightness-110 border border-white/10 text-xs font-medium text-slate-200 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              Clear Chat
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-10">
        {activeTab === "assistant" && (
          <AssistantView
            isOn={isOn}
            status={status}
            messages={messages}
            streamingMessage={streamingMessage}
            settings={settings}
            hudPhase={hudPhase}
            wakeLockActive={wakeLockActive}
            isListening={isListening}
            isRecordingFallback={isRecordingFallback}
            isLowPowerActive={isLowPowerActive}
            batteryLevel={batteryLevel}
            isCharging={isCharging}
            errorMsg={errorMsg}
            screenMode={screenMode}
            screenStream={screenStream}
            screenVideoRef={screenVideoRef}
            uploadedScreen={uploadedScreen}
            onTogglePower={handleTogglePower}
            onSendMessage={handleSendMessage}
            onToggleMic={handleToggleMic}
            onReplayVoice={handleReplayVoice}
            onToggleScreenShare={handleToggleScreenShare}
            onSelectScreenImage={handleSelectScreenImage}
            onClearUploadedScreen={handleClearUploadedScreen}
            onUpdateSettings={handleUpdateSettings}
            onOpenQrScanner={() => setIsQrScannerOpen(true)}
            voiceNotice={voiceNotice}
            onOpenVoiceLockSetup={() => setActiveTab("settings")}
            attachedDocument={attachedDocument}
            attachedWebpageUrl={attachedWebpageUrl}
            onSelectDocumentFile={handleSelectDocumentFile}
            onSetAttachedWebpageUrl={setAttachedWebpageUrl}
            onClearAttachedExternal={handleClearAttachedExternal}
          />
        )}

        {activeTab === "memory" && (
          <MemoryVault
            memories={memories}
            onAddMemory={handleAddMemory}
            onDeleteMemory={handleDeleteMemory}
          />
        )}

        {activeTab === "apps" && (
          <PhoneAppsHub
            actionLogs={actionLogs}
            onTriggerApp={handleTriggerApp}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            settings={settings}
            hudPhase={hudPhase}
            status={status}
            elevenLabsAvailable={elevenLabsAvailable}
            isLowPowerActive={isLowPowerActive}
            batteryLevel={batteryLevel}
            isCharging={isCharging}
            onUpdateSettings={handleUpdateSettings}
            onAnnounceIncomingMessage={handleAnnounceIncomingMessage}
            onTestLowBatteryAlert={() => handleTriggerLowBatteryAlert(14)}
          />
        )}

        {activeTab === "android" && <AndroidSetupGuide />}
      </main>

      <QrScannerModal
        isOpen={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        onDecoded={(qrText) => void handleQrDecoded(qrText)}
      />

      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--hud-header)] backdrop-blur-md border-t border-white/8 transition-colors duration-500"
      >
        <div className="grid grid-cols-5 items-center h-16 pb-safe">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center transition-colors cursor-pointer ${
                  active ? "text-[var(--hud-accent-text)]" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-medium tracking-tight mt-1 whitespace-nowrap">
                  {item.shortLabel ?? item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
