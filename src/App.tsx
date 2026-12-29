import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Settings } from "lucide-react";
import { AssistantView } from "./components/AssistantView";
import { LiveVoiceScreen } from "./components/LiveVoiceScreen";
import { type EdgeVisualizerState } from "./components/EdgeRgbVisualizer";
import { SettingsView } from "./components/SettingsView";
import { QrScannerModal } from "./components/QrScannerModal";
import { ServerWakeScreen, type ServerWakeState } from "./components/ServerWakeScreen";
import { AuthScreen, type AuthUser } from "./components/AuthScreen";
import { HUD_PALETTE_META, resolveHudPalettePhase } from "./utils/hudTheme";
import {
  acquireMicrophoneStream,
  detectMicBlockReason,
  hasHumanSpeech,
  isEmbeddedInIframe,
  isSilentMicSupported,
  startSilentMicListener,
  uint8ArrayToBase64,
  type MicBlockReason,
  type SilentMicController,
  type SilentMicUtterance,
} from "./utils/silentMic";
import type {
  AppTab,
  ChatMessage,
  CustomCricketRule,
  HudPalettePhase,
  MemoryItem,
  PeeSettings,
  PeeStateResponse,
  PeeStatus,
  PhoneAction,
  UserIdentityPhoto,
  VoiceEmotion,
} from "./types/pee";

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
}

interface NetworkInformationLike extends EventTarget {
  effectiveType?: "slow-2g" | "2g" | "3g" | "4g";
  downlink?: number;
  saveData?: boolean;
}

declare global {
  interface Navigator {
    getBattery?: () => Promise<BatteryManagerLike>;
    connection?: NetworkInformationLike;
  }
}

const LEGACY_STATE_CACHE_KEY = "pi_cached_state_v1";
const LEGACY_GEMINI_KEY_STORAGE = "pi_gemini_api_key_v1";
const HEALTH_RETRY_MS = 3000;
const HEALTH_TIMEOUT_MS = 120000;
const HEALTH_REQUEST_TIMEOUT_MS = 5000;

function isServerKeyOrQuotaMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("update it in settings") ||
    lower.includes("gemini api key is missing") ||
    lower.includes("gemini api key is invalid") ||
    lower.includes("this key is not working") ||
    lower.includes("free limit for today is over") ||
    lower.includes("please log in to continue")
  );
}

function detectSlowNetwork(): boolean {
  if (typeof navigator === "undefined" || !navigator.connection) return false;
  const conn = navigator.connection;
  if (conn.saveData) return true;
  if (conn.effectiveType === "slow-2g" || conn.effectiveType === "2g") return true;
  if (conn.effectiveType === "3g" && typeof conn.downlink === "number" && conn.downlink < 1.2) {
    return true;
  }
  return typeof conn.downlink === "number" && conn.downlink > 0 && conn.downlink < 0.9;
}

const MUTE_KEYWORD_RE =
  /\b(mute|shush+|shh+|hush+|quiet|be quiet|shut up|silence|stop talking|stop speaking|pause)\b|म्यूट|चुप(?:\s+हो(?:\s+जाओ?)?)?|शांत(?:\s+हो)?|बोलना\s+बंद|ମ୍ୟୁଟ୍|ଚୁପ୍(?:\s+ହୁଅ)?|ଶାନ୍ତ\s+ହୁଅ|କଥା\s+ବନ୍ଦ/i;

const VOICE_CUES = {
  bol: "बोल",
  thikHai: "ठीक है",
  repeat: "क्या बोल रहा था फिर से बोल",
} as const;
type CueKey = keyof typeof VOICE_CUES;

export default function App() {
  const [serverStatus, setServerStatus] = useState<ServerWakeState | "ready">(() =>
    typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "waking"
  );
  const [healthRetryCycle, setHealthRetryCycle] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [authBootstrap, setAuthBootstrap] = useState<{
    hasUsers: boolean;
    legacyMemoryAvailable: boolean;
  }>({ hasUsers: false, legacyMemoryAvailable: false });
  const [authToken, setAuthToken] = useState<string>("");
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>("assistant");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isLiveOpen, setIsLiveOpen] = useState(false);
  const [isOn, setIsOn] = useState(false);
  const [status, setStatus] = useState<PeeStatus>("off");
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [customCricketRules, setCustomCricketRules] = useState<CustomCricketRule[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingMessage, setStreamingMessage] = useState<ChatMessage | null>(null);
  const [actionLogs, setActionLogs] = useState<PhoneAction[]>([]);
  const [settings, setSettings] = useState<PeeSettings>({
    voiceName: "Fenrir",
    banterLevel: "playful",
    banterIntensity: 70,
    continuousListen: true,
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
  const [isMicOpen, setIsMicOpen] = useState(false);
  const [isSlowNetwork, setIsSlowNetwork] = useState<boolean>(() => detectSlowNetwork());
  const [activeTtsEngine, setActiveTtsEngine] = useState<"gemini" | "device_tts" | "elevenlabs">("gemini");
  const [heardHint, setHeardHint] = useState<string | null>(null);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [micPermissionModal, setMicPermissionModal] = useState<{
    mode: "prompt" | "denied" | "unsupported";
    target: "home" | "live";
    reason?: MicBlockReason;
  } | null>(null);
  const [requestingMicPerm, setRequestingMicPerm] = useState(false);
  const [copiedAppLink, setCopiedAppLink] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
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
  const [userPhoto, setUserPhoto] = useState<UserIdentityPhoto | null>(null);

  const isLowPowerActive =
    settings.lowPowerMode === "on" ||
    (settings.lowPowerMode !== "off" &&
      !isCharging &&
      batteryLevel !== null &&
      batteryLevel <= 20);
  const unlimitedTalkEnabled =
    settings.unlimitedTalk ?? settings.continuousListen ?? true;

  const isOnRef = useRef(false);
  const authTokenRef = useRef(authToken);
  const micOpenRef = useRef(false);
  const isSlowNetworkRef = useRef(isSlowNetwork);
  const statusRef = useRef<PeeStatus>("off");
  const isPausedRef = useRef(false);
  const unlimitedTalkRef = useRef(true);
  const manualMicPausedRef = useRef(false);
  const micBlockedRef = useRef(false);
  const micRestartTimerRef = useRef<number | null>(null);
  const micRetryCountRef = useRef(0);
  const lowBatteryNotifiedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const keepAliveAudioRef = useRef<HTMLAudioElement | null>(null);
  const keepAliveUrlRef = useRef<string | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const silentMicRef = useRef<SilentMicController | null>(null);
  const silentMicSeqRef = useRef(0);
  const silentMicStartPromiseRef = useRef<Promise<boolean> | null>(null);
  const lastMicErrorRef = useRef<string | null>(null);
  const utteranceInFlightRef = useRef(false);
  const isCuePlayingRef = useRef(false);
  const cueGuardUntilRef = useRef(0);
  const cueAudioCacheRef = useRef<
    Partial<Record<CueKey, { audioBase64: string; mimeType: string }>>
  >({});
  const cuesPreloadedRef = useRef(false);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const deltaRafRef = useRef<number | null>(null);
  const pendingDeltaRef = useRef<{ id: string; text: string } | null>(null);
  const postSpeechCooldownUntilRef = useRef<number>(0);
  const speechKeepAliveTimerRef = useRef<number | null>(null);
  const heardHintTimerRef = useRef<number | null>(null);
  const ttsNextRetryAtRef = useRef<number | null>(null);
  const lastBusyCueAtRef = useRef<number>(0);
  const visualizerEnergyRef = useRef<EdgeVisualizerState>({
    level: 0,
    bands: [0, 0, 0, 0],
    source: "idle",
  });

  const updateStatus = useCallback((next: PeeStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  useEffect(() => {
    isOnRef.current = isOn;
  }, [isOn]);

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    micOpenRef.current = isMicOpen;
  }, [isMicOpen]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    unlimitedTalkRef.current = unlimitedTalkEnabled;
  }, [unlimitedTalkEnabled]);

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

  useEffect(() => {
    isSlowNetworkRef.current = isSlowNetwork;
  }, [isSlowNetwork]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.connection) return;
    const conn = navigator.connection;
    const syncNetwork = () => setIsSlowNetwork(detectSlowNetwork());
    syncNetwork();
    conn.addEventListener?.("change", syncNetwork);
    return () => {
      conn.removeEventListener?.("change", syncNetwork);
    };
  }, []);

  const showHeardHint = useCallback((msg: string, durationMs = 4200) => {
    if (heardHintTimerRef.current !== null) {
      window.clearTimeout(heardHintTimerRef.current);
    }
    setHeardHint(msg);
    heardHintTimerRef.current = window.setTimeout(() => {
      heardHintTimerRef.current = null;
      setHeardHint(null);
    }, durationMs);
  }, []);

  const handleRetryServerCheck = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setServerStatus("offline");
      return;
    }
    setServerStatus("waking");
    setHealthRetryCycle((prev) => prev + 1);
  }, []);

  // Poll lightweight /api/health endpoint every 3s until server wakes up (2m timeout + offline handling)
  useEffect(() => {
    if (serverStatus === "ready") return;

    let cancelled = false;
    let retryTimer: number | null = null;
    let activeController: AbortController | null = null;
    const startedAt = Date.now();

    const clearPending = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (activeController) {
        activeController.abort();
        activeController = null;
      }
    };

    const scheduleNext = () => {
      if (cancelled) return;
      if (Date.now() - startedAt >= HEALTH_TIMEOUT_MS) {
        setServerStatus("timeout");
        return;
      }
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        void checkHealth();
      }, HEALTH_RETRY_MS);
    };

    const checkHealth = async () => {
      if (cancelled) return;

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setServerStatus("offline");
        return;
      }

      if (Date.now() - startedAt >= HEALTH_TIMEOUT_MS) {
        setServerStatus("timeout");
        return;
      }

      const controller = new AbortController();
      activeController = controller;
      const reqTimeout = window.setTimeout(() => controller.abort(), HEALTH_REQUEST_TIMEOUT_MS);

      try {
        const res = await fetch("/api/health", {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        window.clearTimeout(reqTimeout);
        if (activeController === controller) activeController = null;
        if (cancelled) return;

        if (res.ok) {
          const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
          if (data?.ok === true) {
            setServerStatus("ready");
            return;
          }
        }
        scheduleNext();
      } catch {
        window.clearTimeout(reqTimeout);
        if (activeController === controller) activeController = null;
        if (cancelled) return;

        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          setServerStatus("offline");
          return;
        }
        scheduleNext();
      }
    };

    const handleOffline = () => {
      clearPending();
      if (!cancelled) setServerStatus("offline");
    };

    const handleOnline = () => {
      if (!cancelled) {
        setServerStatus("waking");
        setHealthRetryCycle((prev) => prev + 1);
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    if (serverStatus === "waking") {
      void checkHealth();
    }

    return () => {
      cancelled = true;
      clearPending();
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [healthRetryCycle, serverStatus]);

  // Scrub any legacy shared browser caches or stored API keys on startup
  useEffect(() => {
    try {
      window.localStorage.removeItem(LEGACY_STATE_CACHE_KEY);
      window.localStorage.removeItem(LEGACY_GEMINI_KEY_STORAGE);
    } catch {
      // ignore storage errors
    }
  }, []);

  const clearLocalSessionState = useCallback(() => {
    authTokenRef.current = "";
    setAuthToken("");
    setAuthUser(null);
    setMemories([]);
    setMessages([]);
    setStreamingMessage(null);
    setActionLogs([]);
    setCustomCricketRules([]);
    setUserPhoto(null);
    setUploadedScreen(null);
    setAttachedDocument(null);
    setAttachedWebpageUrl(null);
    setActiveTab("assistant");
    setIsOn(false);
    isOnRef.current = false;
    setIsMicOpen(false);
    micOpenRef.current = false;
    setErrorMsg(null);
    updateStatus("off");
    try {
      window.localStorage.removeItem(LEGACY_STATE_CACHE_KEY);
    } catch {
      // ignore storage errors
    }
  }, [updateStatus]);

  const authFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const token = authTokenRef.current;
      const headers = new Headers(init.headers);
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
      const res = await fetch(url, { ...init, headers });
      if (res.status === 401 && url.startsWith("/api/pee/")) {
        const body = (await res.clone().json().catch(() => null)) as { error?: string } | null;
        if (body?.error === "Please log in to continue.") {
          clearLocalSessionState();
        }
      }
      return res;
    },
    [clearLocalSessionState]
  );

  // Load public auth bootstrap status (whether legacy memory can be claimed by the first account)
  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/status", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          hasUsers?: boolean;
          legacyMemoryAvailable?: boolean;
        };
        setAuthBootstrap({
          hasUsers: Boolean(data.hasUsers),
          legacyMemoryAvailable: Boolean(data.legacyMemoryAvailable),
        });
      }
    } catch {
      // ignore transient network error
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    if (serverStatus !== "ready") return;
    void refreshAuthStatus();
  }, [refreshAuthStatus, serverStatus]);

  // Backend sync strictly after user logs in with a verified session token
  useEffect(() => {
    if (serverStatus !== "ready" || !authToken || !authUser) return;

    let cancelled = false;
    authFetch("/api/pee/state", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load state");
        return res.json();
      })
      .then((data: PeeStateResponse) => {
        if (cancelled) return;
        setMemories(Array.isArray(data.memories) ? data.memories : []);
        setCustomCricketRules(Array.isArray(data.customCricketRules) ? data.customCricketRules : []);
        setMessages(Array.isArray(data.messages) ? data.messages : []);
        setActionLogs(Array.isArray(data.actionLogs) ? data.actionLogs : []);
        if (data.settings) setSettings(data.settings);
        setUserPhoto(data.userPhoto ?? null);
        setElevenLabsAvailable(Boolean(data.elevenLabsAvailable));
        if (data.ttsStatus) {
          setActiveTtsEngine(data.ttsStatus.ttsMode);
          ttsNextRetryAtRef.current = data.ttsStatus.nextRetryAt ?? null;
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg("Could not connect to Philos backend.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authFetch, authToken, authUser, serverStatus]);

  const audioUrlRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const aiInputGainRef = useRef<GainNode | null>(null);
  const aiPresenceFilterRef = useRef<BiquadFilterNode | null>(null);
  const aiAnalyserRef = useRef<AnalyserNode | null>(null);
  const aiFreqBinsRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const activePlaybackResolversRef = useRef<Set<() => void>>(new Set());
  const pcmEndTimerRef = useRef<number | null>(null);
  const voiceNameRef = useRef<PeeSettings["voiceName"]>(settings.voiceName);

  useEffect(() => {
    voiceNameRef.current = settings.voiceName;
    const isFenrir = settings.voiceName === "Fenrir";
    if (aiInputGainRef.current) {
      aiInputGainRef.current.gain.value = isFenrir ? 3.5 : 2.6;
    }
    if (aiPresenceFilterRef.current) {
      aiPresenceFilterRef.current.gain.value = isFenrir ? 3.5 : 2.0;
    }
  }, [settings.voiceName]);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === "undefined") return null;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      let ctx: AudioContext;
      try {
        ctx = new Ctx({ latencyHint: "interactive" });
      } catch {
        ctx = new Ctx();
      }
      audioCtxRef.current = ctx;

      const isFenrir = voiceNameRef.current === "Fenrir";
      const inputGain = ctx.createGain();
      inputGain.gain.value = isFenrir ? 3.5 : 2.6;

      // Boost vocal presence (~2.2kHz) so deep voices like Fenrir stay loud and crisp on phone speakers
      const presenceFilter = ctx.createBiquadFilter();
      presenceFilter.type = "highshelf";
      presenceFilter.frequency.value = 2200;
      presenceFilter.gain.value = isFenrir ? 3.5 : 2.0;

      // Soft ceiling limiter prevents digital clipping while keeping overall speech loudness high
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -6;
      compressor.knee.value = 6;
      compressor.ratio.value = 12;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.08;

      const makeupGain = ctx.createGain();
      makeupGain.gain.value = 1.25;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.65;

      inputGain.connect(presenceFilter);
      presenceFilter.connect(compressor);
      compressor.connect(makeupGain);
      makeupGain.connect(analyser);
      analyser.connect(ctx.destination);

      aiInputGainRef.current = inputGain;
      aiPresenceFilterRef.current = presenceFilter;
      aiAnalyserRef.current = analyser;
      aiFreqBinsRef.current = new Uint8Array(analyser.frequencyBinCount);
    }
    if (audioCtxRef.current.state === "suspended") {
      void audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  const getKeepAliveAudioUrl = useCallback((): string | null => {
    if (typeof window === "undefined") return null;
    if (keepAliveUrlRef.current) return keepAliveUrlRef.current;

    // 2-second 8kHz mono pure-zero silence WAV keeps Android Chrome's background audio/mic service alive when screen is off
    const sampleRate = 8000;
    const numSamples = sampleRate * 2;
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);
    const writeAscii = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };
    writeAscii(0, "RIFF");
    view.setUint32(4, 36 + numSamples * 2, true);
    writeAscii(8, "WAVE");
    writeAscii(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeAscii(36, "data");
    view.setUint32(40, numSamples * 2, true);

    const url = URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }));
    keepAliveUrlRef.current = url;
    return url;
  }, []);

  const startKeepAliveAudio = useCallback(() => {
    if (typeof window === "undefined" || !isOnRef.current) return;
    if (!keepAliveAudioRef.current) {
      const el = new Audio();
      el.loop = true;
      el.volume = 0.01;
      el.setAttribute("playsinline", "true");
      keepAliveAudioRef.current = el;
    }
    const el = keepAliveAudioRef.current;
    const url = getKeepAliveAudioUrl();
    if (url && el.src !== url) {
      el.src = url;
    }
    if (el.paused) {
      el.play().catch(() => {
        // Ignore if autoplay gated before gesture
      });
    }
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "playing";
      } catch {
        // ignore mediaSession state errors
      }
    }
  }, [getKeepAliveAudioUrl]);

  const stopKeepAliveAudio = useCallback(() => {
    if (keepAliveAudioRef.current) {
      try {
        keepAliveAudioRef.current.pause();
        keepAliveAudioRef.current.currentTime = 0;
      } catch {
        // ignore keepalive pause errors
      }
    }
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "none";
      } catch {
        // ignore mediaSession state errors
      }
    }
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
  const lastSpeechCancelAtRef = useRef<number>(0);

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

      const wantOdia = targetLang.toLowerCase().startsWith("or");
      const wantHindi = targetLang.toLowerCase().startsWith("hi");

      for (const v of voices) {
        const lang = (v.lang || "").toLowerCase().replace("_", "-");
        const name = v.name || "";
        const isMale = maleRe.test(name) && !femaleRe.test(name);
        const isFemale = femaleRe.test(name);

        let score = -999;
        if (wantOdia) {
          if (lang === "or-in") score = 65;
          else if (lang.startsWith("or")) score = 52;
          else if (lang === "hi-in") score = 32;
          else if (lang.startsWith("hi")) score = 24;
        } else if (wantHindi) {
          if (lang === "hi-in") score = 60;
          else if (lang.startsWith("hi")) score = 48;
        } else {
          if (lang === "en-in") score = 55;
          else if (lang.startsWith("en")) score = 45;
        }

        // Never bind an incompatible language voice (e.g. en-US) to Hindi/Odia Devanagari text
        if (score < 0) continue;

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

  const isAudioPlayingNow = useCallback((): boolean => {
    if (statusRef.current === "speaking" || statusRef.current === "waking") {
      return true;
    }
    if (pcmEndTimerRef.current !== null || activeSourcesRef.current.size > 0) {
      return true;
    }
    if (
      audioRef.current &&
      !audioRef.current.paused &&
      !audioRef.current.ended &&
      audioRef.current.currentTime > 0
    ) {
      return true;
    }
    if (
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      window.speechSynthesis.speaking
    ) {
      return true;
    }
    return false;
  }, []);

  const isSpeechOutputActive = useCallback((): boolean => {
    if (statusRef.current === "thinking" || isAudioPlayingNow()) {
      return true;
    }
    return Date.now() < postSpeechCooldownUntilRef.current;
  }, [isAudioPlayingNow]);

  const stopSpeechOutput = useCallback(() => {
    speechSeqRef.current += 1;
    if (speechKeepAliveTimerRef.current !== null) {
      window.clearInterval(speechKeepAliveTimerRef.current);
      speechKeepAliveTimerRef.current = null;
    }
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
    for (const resolvePlayback of activePlaybackResolversRef.current) {
      resolvePlayback();
    }
    activePlaybackResolversRef.current.clear();

    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.removeAttribute("src");
        audioRef.current.load();
      } catch {
        // ignore audio reset errors
      }
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
          lastSpeechCancelAtRef.current = Date.now();
        }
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

      const synth = window.speechSynthesis;
      const wasSpeaking = synth.speaking || synth.pending;

      // Cancel previous browser speech only when active (calling cancel() when idle drops utterances on Android Chrome)
      if (wasSpeaking) {
        try {
          synth.cancel();
          lastSpeechCancelAtRef.current = Date.now();
        } catch {
          // ignore
        }
      }
      speechSeqRef.current += 1;
      const mySeq = speechSeqRef.current;

      const sinceCancelMs = Date.now() - lastSpeechCancelAtRef.current;
      if (sinceCancelMs < 110) {
        await new Promise((r) => window.setTimeout(r, 110 - sinceCancelMs));
      }
      if (isPausedRef.current || speechSeqRef.current !== mySeq) {
        return false;
      }
      const voices =
        browserVoicesRef.current.length > 0
          ? browserVoicesRef.current
          : synth.getVoices();
      if (voices.length > 0) {
        browserVoicesRef.current = voices;
      }

      // Select or-IN for Odia script/mode, hi-IN for Hindi mode/Devanagari, or en-IN for pure English
      const hasOdiaScript = /[\u0B00-\u0B7F]/.test(cleanText);
      const hasHindiScript = /[\u0900-\u097F]/.test(cleanText);
      const targetLang =
        hasOdiaScript || settings.language === "or"
          ? "or-IN"
          : settings.language === "en" && !hasHindiScript
          ? "en-IN"
          : "hi-IN";
      const { voice, isMale } = pickPreferredMaleVoice(voices, targetLang);

      setErrorMsg(null);
      updateStatus("speaking");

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
          let hasStarted = false;
          let watchdogTimer: number | null = null;
          const startedAt = Date.now();
          const maxDurationMs = Math.max(2600, Math.min(20000, cleanText.length * 120 + 2000));

          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            if (watchdogTimer !== null) {
              window.clearTimeout(watchdogTimer);
              watchdogTimer = null;
            }
            if (speechKeepAliveTimerRef.current !== null) {
              window.clearInterval(speechKeepAliveTimerRef.current);
              speechKeepAliveTimerRef.current = null;
            }
            if (ok) {
              postSpeechCooldownUntilRef.current = Date.now() + 240;
            }
            if (speechSeqRef.current === mySeq && isOnRef.current && !isPausedRef.current) {
              updateStatus(micOpenRef.current ? "listening" : "idle");
              resumeUnlimitedListeningRef.current();
            }
            resolve(ok);
          };

          // Watchdog guarantees mic NEVER locks up if Android/Chrome drops speechSynthesis.onend
          watchdogTimer = window.setTimeout(() => finish(true), maxDurationMs);

          // Poll every 250ms to catch silent Android/Chrome endings without cutting off slow TTS warmups
          let lastResumePulse = startedAt;
          if (speechKeepAliveTimerRef.current !== null) {
            window.clearInterval(speechKeepAliveTimerRef.current);
          }
          speechKeepAliveTimerRef.current = window.setInterval(() => {
            if (settled) return;
            try {
              const warmupWaitMs = hasStarted ? 550 : 1500;
              if (!synth.speaking && !synth.pending && Date.now() - startedAt > warmupWaitMs) {
                finish(hasStarted);
                return;
              }
              if (
                synth.speaking &&
                !synth.paused &&
                Date.now() - lastResumePulse >= 9500
              ) {
                lastResumePulse = Date.now();
                synth.pause();
                synth.resume();
              }
            } catch {
              // ignore browser quirk
            }
          }, 250);

          utterance.onstart = () => {
            hasStarted = true;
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

          try {
            if (synth.paused) {
              synth.resume();
            }
          } catch {
            // ignore resume errors
          }
          synth.speak(utterance);
        } catch {
          resolve(false);
        }
      });
    },
    [pickPreferredMaleVoice, settings.language, updateStatus]
  );

  // Drive edge RGB visualizer during P.I speech output (PCM AnalyserNode or speechSynthesis cadence)
  useEffect(() => {
    if (!isOn) {
      visualizerEnergyRef.current = { level: 0, bands: [0, 0, 0, 0], source: "idle" };
      return;
    }
    if (status !== "speaking") {
      return;
    }
    let phase = 0;
    const id = window.setInterval(() => {
      if (statusRef.current !== "speaking") return;
      const analyser = aiAnalyserRef.current;
      const bins = aiFreqBinsRef.current;
      if (analyser && bins && activeSourcesRef.current.size > 0) {
        analyser.getByteFrequencyData(bins);
        const step = Math.max(1, Math.floor(bins.length / 4));
        const readBand = (g: number) => {
          const s = g * step;
          const e = Math.min(bins.length, s + step);
          let sum = 0;
          for (let i = s; i < e; i++) sum += bins[i];
          return Math.min(1, sum / Math.max(1, (e - s) * 185));
        };
        const b0 = readBand(0);
        const b1 = readBand(1);
        const b2 = readBand(2);
        const b3 = readBand(3);
        const level = Math.min(1, (b0 + b1 + b2 + b3) / 3.2);
        visualizerEnergyRef.current = {
          level,
          bands: [b0, b1, b2, b3],
          source: "ai",
        };
      } else {
        phase += 0.42;
        const b0 = 0.35 + 0.35 * Math.abs(Math.sin(phase));
        const b1 = 0.4 + 0.4 * Math.abs(Math.cos(phase * 1.3));
        const b2 = 0.3 + 0.38 * Math.abs(Math.sin(phase * 1.7 + 1));
        const b3 = 0.25 + 0.3 * Math.abs(Math.cos(phase * 2.1));
        visualizerEnergyRef.current = {
          level: Math.min(1, (b0 + b1 + b2) / 2.4),
          bands: [b0, b1, b2, b3],
          source: "ai",
        };
      }
    }, 36);
    return () => {
      window.clearInterval(id);
      if (visualizerEnergyRef.current.source === "ai") {
        visualizerEnergyRef.current = { level: 0, bands: [0, 0, 0, 0], source: "idle" };
      }
    };
  }, [isOn, status]);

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
      if (aiInputGainRef.current) {
        source.connect(aiInputGainRef.current);
      } else if (aiAnalyserRef.current) {
        source.connect(aiAnalyserRef.current);
      } else {
        source.connect(ctx.destination);
      }

      const schedulePlayback = () => {
        if (isPausedRef.current) return;
        const leadIn = nextPlayTimeRef.current <= ctx.currentTime ? 0.03 : 0.01;
        const startAt = Math.max(ctx.currentTime + leadIn, nextPlayTimeRef.current);
        source.start(startAt);
        nextPlayTimeRef.current = startAt + buffer.duration;
        activeSourcesRef.current.add(source);
        source.onended = () => {
          activeSourcesRef.current.delete(source);
        };
      };

      if (ctx.state === "suspended") {
        void ctx
          .resume()
          .then(schedulePlayback)
          .catch(() => {
            schedulePlayback();
          });
      } else {
        schedulePlayback();
      }
    },
    [ensureAudioContext]
  );

  const resumeUnlimitedListeningRef = useRef<() => void>(() => {});

  const finishPcmStream = useCallback(
    (warningMessage?: string | null) => {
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
        postSpeechCooldownUntilRef.current = Date.now() + 260;
        if (isOnRef.current && !isPausedRef.current) {
          updateStatus(micOpenRef.current ? "listening" : "idle");
          resumeUnlimitedListeningRef.current();
        }
        return;
      }
      pcmEndTimerRef.current = window.setTimeout(() => {
        pcmEndTimerRef.current = null;
        postSpeechCooldownUntilRef.current = Date.now() + 260;
        if (isOnRef.current && !isPausedRef.current) {
          updateStatus(micOpenRef.current ? "listening" : "idle");
          resumeUnlimitedListeningRef.current();
        }
      }, remainingMs + 40);
    },
    [updateStatus]
  );

  const playMaleAudio = useCallback(
    async (
      text: string,
      preloadedBase64?: string | null,
      preloadedMimeType?: string | null,
      emotion?: VoiceEmotion,
      options?: {
        allowFetch?: boolean;
        warningMessage?: string | null;
        ttsMode?: "gemini" | "elevenlabs" | "device_tts";
      }
    ) => {
      if (isPausedRef.current) return;
      if (!isOnRef.current && !preloadedBase64 && !options?.allowFetch) return;
      stopSpeechOutput();
      const callSeq = speechSeqRef.current;

      let base64 = preloadedBase64 ?? null;
      let mimeType = preloadedMimeType || "audio/wav";
      let resolvedEngine: "gemini" | "elevenlabs" | "device_tts" =
        options?.ttsMode ?? "gemini";

      if (!base64 && !options?.allowFetch) {
        setActiveTtsEngine("device_tts");
        if (options?.warningMessage) {
          setErrorMsg(options.warningMessage);
        } else {
          setErrorMsg(null);
        }
        // Gemini/ElevenLabs TTS quota exhausted or unavailable: speak immediately with phone TTS
        const spokeWithFallback = await speakWithBrowserFallback(text);
        if (!spokeWithFallback) {
          if (speechSeqRef.current === callSeq && isOnRef.current && !isPausedRef.current) {
            updateStatus(micOpenRef.current ? "listening" : "idle");
            resumeUnlimitedListeningRef.current();
          }
        }
        return;
      }

      if (isPausedRef.current) return;
      updateStatus("speaking");
      let usedFallback = false;

      try {
        if (!base64 && options?.allowFetch) {
          const res = await authFetch("/api/pee/speak", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              text,
              voiceName: settings.voiceName,
              emotion,
            }),
          });
          const payload = (await res.json()) as {
            audioBase64?: string | null;
            mimeType?: string;
            provider?: "gemini" | "elevenlabs";
            ttsMode?: "gemini" | "elevenlabs" | "device_tts";
            error?: string;
          };
          if (!res.ok) {
            throw new Error(payload.error || "Voice synthesis failed.");
          }
          base64 = payload.audioBase64 ?? null;
          if (payload.mimeType) mimeType = payload.mimeType;
          resolvedEngine = payload.ttsMode ?? payload.provider ?? "gemini";

          if (!base64 || resolvedEngine === "device_tts") {
            setActiveTtsEngine("device_tts");
            setErrorMsg(null);
            usedFallback = true;
            const spokeWithFallback = await speakWithBrowserFallback(text);
            if (!spokeWithFallback && speechSeqRef.current === callSeq && isOnRef.current && !isPausedRef.current) {
              updateStatus(micOpenRef.current ? "listening" : "idle");
              resumeUnlimitedListeningRef.current();
            }
            return;
          }
        }

        if (!base64) {
          throw new Error("Voice audio was empty.");
        }

        setActiveTtsEngine(resolvedEngine === "elevenlabs" ? "elevenlabs" : "gemini");
        setErrorMsg(null);

        if (speechSeqRef.current !== callSeq || isPausedRef.current) {
          return;
        }

        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }

        let playedViaWebAudio = false;
        const ctx = ensureAudioContext();
        if (ctx) {
          try {
            if (ctx.state === "suspended") {
              await ctx.resume();
            }
            const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
            if (speechSeqRef.current !== callSeq || isPausedRef.current) {
              return;
            }
            await new Promise<void>((resolve) => {
              let settled = false;
              const finishPlayback = () => {
                if (settled) return;
                settled = true;
                window.clearTimeout(cleanupTimer);
                activePlaybackResolversRef.current.delete(finishPlayback);
                activeSourcesRef.current.delete(source);
                resolve();
              };
              const source = ctx.createBufferSource();
              source.buffer = decoded;
              if (aiInputGainRef.current) {
                source.connect(aiInputGainRef.current);
              } else if (aiAnalyserRef.current) {
                source.connect(aiAnalyserRef.current);
              } else {
                source.connect(ctx.destination);
              }
              const cleanupTimer = window.setTimeout(
                finishPlayback,
                Math.max(2500, Math.ceil(decoded.duration * 1000) + 1200)
              );
              activePlaybackResolversRef.current.add(finishPlayback);
              activeSourcesRef.current.add(source);
              source.onended = finishPlayback;
              source.start(0);
            });
            playedViaWebAudio = true;
          } catch {
            playedViaWebAudio = false;
          }
        }

        if (!playedViaWebAudio) {
          if (speechSeqRef.current !== callSeq || isPausedRef.current) {
            return;
          }
          const audioBlob = new Blob([bytes], { type: mimeType });
          const blobUrl = URL.createObjectURL(audioBlob);
          audioUrlRef.current = blobUrl;

          await new Promise<void>((resolve, reject) => {
            if (!audioRef.current) {
              audioRef.current = new Audio();
            }
            const audio = audioRef.current;
            audio.volume = 1.0;
            let settled = false;
            const finishElementPlayback = () => {
              if (settled) return;
              settled = true;
              window.clearTimeout(cleanupTimer);
              activePlaybackResolversRef.current.delete(finishElementPlayback);
              if (audioUrlRef.current === blobUrl) {
                URL.revokeObjectURL(blobUrl);
                audioUrlRef.current = null;
              }
              resolve();
            };
            const cleanupTimer = window.setTimeout(finishElementPlayback, 22000);
            activePlaybackResolversRef.current.add(finishElementPlayback);
            audio.src = blobUrl;
            audio.onended = finishElementPlayback;
            audio.onerror = () => {
              if (settled) return;
              settled = true;
              window.clearTimeout(cleanupTimer);
              activePlaybackResolversRef.current.delete(finishElementPlayback);
              reject(new Error("Audio playback failed."));
            };
            audio.play().catch(() => {
              if (settled) return;
              settled = true;
              window.clearTimeout(cleanupTimer);
              activePlaybackResolversRef.current.delete(finishElementPlayback);
              reject(
                new Error(
                  "Tap Play voice on Philos's message to hear the male voice."
                )
              );
            });
          });
        }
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
              : "Could not play Philos's voice right now.";
          setErrorMsg(msg);
          if (isOnRef.current && !isPausedRef.current) {
            updateStatus(micOpenRef.current ? "listening" : "idle");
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
          postSpeechCooldownUntilRef.current = Date.now() + 260;
          updateStatus(micOpenRef.current ? "listening" : "idle");
          resumeUnlimitedListeningRef.current();
        }
      }
    },
    [ensureAudioContext, settings.voiceName, speakWithBrowserFallback, stopSpeechOutput, updateStatus]
  );

  const preloadVoiceCues = useCallback(async (forceRefresh = false) => {
    if (!authTokenRef.current) return;
    if (cuesPreloadedRef.current && !forceRefresh) return;
    cuesPreloadedRef.current = true;
    try {
      const res = await authFetch("/api/pee/cues");
      if (!res.ok) {
        cuesPreloadedRef.current = false;
        if (res.status === 400 || res.status === 401) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          if (errData.error && errData.error !== "Please log in to continue.") {
            setErrorMsg(errData.error);
          }
        }
        return;
      }
      const data = (await res.json()) as Partial<
        Record<CueKey, { audioBase64: string; mimeType: string } | null>
      > & {
        ttsMode?: "gemini" | "elevenlabs" | "device_tts";
        nextRetryAt?: number | null;
      };
      if (data.ttsMode) {
        setActiveTtsEngine(data.ttsMode);
      }
      ttsNextRetryAtRef.current = data.nextRetryAt ?? null;
      let gotAny = false;
      (["bol", "thikHai", "repeat"] as const).forEach((key) => {
        if (data[key]?.audioBase64) {
          cueAudioCacheRef.current[key] = data[key]!;
          gotAny = true;
        }
      });
      if (!gotAny && data.ttsMode !== "device_tts") {
        cuesPreloadedRef.current = false;
      }
    } catch {
      cuesPreloadedRef.current = false;
    }
  }, [authFetch]);

  useEffect(() => {
    if (serverStatus !== "ready" || !authToken || !authUser) return;
    cueAudioCacheRef.current = {};
    cuesPreloadedRef.current = false;
    void preloadVoiceCues(true);
  }, [authToken, authUser, preloadVoiceCues, serverStatus, settings.language, settings.ttsProvider, settings.voiceName]);

  // Automatically probe and switch back to Gemini TTS (Fenrir) as soon as quota recovers
  useEffect(() => {
    if (!authToken || !authUser || activeTtsEngine !== "device_tts" || settings.ttsProvider === "elevenlabs") {
      return;
    }
    let cancelled = false;
    const probeRecovery = async () => {
      try {
        const res = await authFetch("/api/pee/tts-status?probe=1");
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          ttsMode?: "gemini" | "elevenlabs" | "device_tts";
          geminiTtsReady?: boolean;
          nextRetryAt?: number | null;
          error?: string | null;
        };
        if (data.error && !cancelled) {
          setErrorMsg(data.error);
          return;
        }
        ttsNextRetryAtRef.current = data.nextRetryAt ?? null;
        if (!cancelled && data.geminiTtsReady && data.ttsMode === "gemini") {
          setActiveTtsEngine("gemini");
          cueAudioCacheRef.current = {};
          cuesPreloadedRef.current = false;
          void preloadVoiceCues(true);
        }
      } catch {
        // ignore transient network failure
      }
    };

    const nextAt = ttsNextRetryAtRef.current;
    const initialDelay =
      nextAt && nextAt > Date.now()
        ? Math.min(60_000, Math.max(4_000, nextAt - Date.now() + 800))
        : 25_000;

    const firstTimer = window.setTimeout(() => {
      void probeRecovery();
    }, initialDelay);
    const intervalId = window.setInterval(() => {
      void probeRecovery();
    }, 45_000);

    return () => {
      cancelled = true;
      window.clearTimeout(firstTimer);
      window.clearInterval(intervalId);
    };
  }, [activeTtsEngine, authFetch, authToken, authUser, preloadVoiceCues, settings.ttsProvider]);

  const playInstantCue = useCallback(
    async (cueKey: CueKey) => {
      isCuePlayingRef.current = true;
      cueGuardUntilRef.current = Date.now() + 1800;
      const phrase = VOICE_CUES[cueKey];
      const cached = cueAudioCacheRef.current[cueKey];
      try {
        if (cached?.audioBase64) {
          await playMaleAudio(
            phrase,
            cached.audioBase64,
            cached.mimeType,
            cueKey === "bol" ? "energetic" : "warm",
            { allowFetch: false, ttsMode: "gemini" }
          );
        } else {
          if (!cuesPreloadedRef.current) {
            void preloadVoiceCues(false);
          }
          await speakWithBrowserFallback(phrase);
        }
      } finally {
        cueGuardUntilRef.current = Date.now() + 140;
        isCuePlayingRef.current = false;
        if (isOnRef.current) {
          updateStatus(micOpenRef.current ? "listening" : "idle");
        }
      }
    },
    [playMaleAudio, preloadVoiceCues, speakWithBrowserFallback, updateStatus]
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

  const resizeImageFileToBase64 = useCallback(
    (
      file: File,
      maxDimension: number,
      quality: number
    ): Promise<{ base64: string; mimeType: string; dataUrl: string }> => {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Could not read selected image."));
        reader.onload = () => {
          const rawDataUrl = String(reader.result || "");
          const [rawMeta, rawBase64] = rawDataUrl.split(",");
          if (!rawBase64) {
            reject(new Error("Invalid image file."));
            return;
          }
          const mimeMatch = rawMeta?.match(/data:([^;]+);/);
          const rawMime = mimeMatch?.[1] || "image/jpeg";

          const img = new Image();
          img.onerror = () => {
            resolve({ base64: rawBase64, mimeType: rawMime, dataUrl: rawDataUrl });
          };
          img.onload = () => {
            try {
              const scale = Math.min(
                1,
                maxDimension / Math.max(img.width || 1, img.height || 1)
              );
              const targetWidth = Math.max(1, Math.round(img.width * scale));
              const targetHeight = Math.max(1, Math.round(img.height * scale));
              const canvas = document.createElement("canvas");
              canvas.width = targetWidth;
              canvas.height = targetHeight;
              const ctx = canvas.getContext("2d");
              if (!ctx) {
                resolve({ base64: rawBase64, mimeType: rawMime, dataUrl: rawDataUrl });
                return;
              }
              ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
              const compressedDataUrl = canvas.toDataURL("image/jpeg", quality);
              const compressedBase64 = compressedDataUrl.split(",")[1];
              if (!compressedBase64) {
                resolve({ base64: rawBase64, mimeType: rawMime, dataUrl: rawDataUrl });
                return;
              }
              resolve({
                base64: compressedBase64,
                mimeType: "image/jpeg",
                dataUrl: compressedDataUrl,
              });
            } catch {
              resolve({ base64: rawBase64, mimeType: rawMime, dataUrl: rawDataUrl });
            }
          };
          img.src = rawDataUrl;
        };
        reader.readAsDataURL(file);
      });
    },
    []
  );

  const handleSelectScreenImage = useCallback(
    (file: File) => {
      void resizeImageFileToBase64(file, 1024, 0.84)
        .then(({ base64, mimeType, dataUrl }) => {
          setUploadedScreen({
            base64,
            mimeType,
            previewUrl: dataUrl,
          });
        })
        .catch(() => {
          setErrorMsg("Photo load nahi ho paayi, dobara try karein.");
        });
    },
    [resizeImageFileToBase64]
  );

  const handleClearUploadedScreen = useCallback(() => {
    setUploadedScreen(null);
  }, []);

  const handleSaveUserPhoto = useCallback(
    async (file: File, name = "Goutam") => {
      setErrorMsg(null);
      try {
        const { base64, mimeType } = await resizeImageFileToBase64(file, 512, 0.82);
        const res = await authFetch("/api/pee/user-photo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim() || "Goutam",
            imageBase64: base64,
            mimeType,
          }),
        });
        const data = (await res.json()) as {
          userPhoto?: UserIdentityPhoto | null;
          memories?: MemoryItem[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || "Could not save your photo.");
        }
        if (data.userPhoto !== undefined) setUserPhoto(data.userPhoto ?? null);
        if (Array.isArray(data.memories)) setMemories(data.memories);
        const savedName = data.userPhoto?.name || name.trim() || "Goutam";
        showHeardHint(
          `${savedName} ki photo save ho gayi! Ab P aapko kisi bhi photo mein pehchan lega.`,
          5000
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Could not save your photo.");
      }
    },
    [resizeImageFileToBase64, showHeardHint]
  );

  const handleDeleteUserPhoto = useCallback(async () => {
    setErrorMsg(null);
    const res = await authFetch("/api/pee/user-photo", { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as {
        userPhoto?: UserIdentityPhoto | null;
        memories?: MemoryItem[];
      };
      setUserPhoto(data.userPhoto ?? null);
      if (Array.isArray(data.memories)) setMemories(data.memories);
      showHeardHint("Saved user identity photo hata di gayi.", 3500);
    }
  }, [showHeardHint]);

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
      const maxWidth = isSlowNetwork ? 640 : 960;
      const scale = Math.min(1, maxWidth / video.videoWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const jpegQuality = isSlowNetwork ? 0.42 : isLowPowerActive ? 0.5 : 0.65;
        const dataUrl = canvas.toDataURL("image/jpeg", jpegQuality);
        const base64 = dataUrl.split(",")[1];
        if (base64) {
          return { base64, mimeType: "image/jpeg" };
        }
      }
    }

    if (screenMode === "hud") {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return null;
      }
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
        ctx.fillText("PHILOS · GOUTAM'S SCREEN VIEW", 56, 86);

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
  }, [hudPhase, isLowPowerActive, isSlowNetwork, screenMode, uploadedScreen]);

  const stopListening = useCallback(() => {
    silentMicSeqRef.current += 1;
    silentMicStartPromiseRef.current = null;
    if (micRestartTimerRef.current !== null) {
      window.clearTimeout(micRestartTimerRef.current);
      micRestartTimerRef.current = null;
    }
    if (silentMicRef.current) {
      silentMicRef.current.stop();
      silentMicRef.current = null;
    }
    setIsListening(false);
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

  const muteMicWithCue = useCallback(() => {
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    clearStreamingDraft();
    stopSpeechOutput();
    isPausedRef.current = false;
    manualMicPausedRef.current = true;
    micOpenRef.current = false;
    setIsMicOpen(false);
    stopListening();
    updateStatus(isOnRef.current ? "idle" : "off");
  }, [clearStreamingDraft, stopListening, stopSpeechOutput, updateStatus]);

  const openMicWithCue = useCallback(() => {
    isPausedRef.current = false;
    manualMicPausedRef.current = false;
    micOpenRef.current = true;
    setIsMicOpen(true);
    updateStatus("listening");
  }, [updateStatus]);

  const handleBargeIn = useCallback(() => {
    if (
      !isOnRef.current ||
      !micOpenRef.current ||
      isCuePlayingRef.current ||
      Date.now() < cueGuardUntilRef.current
    ) {
      return;
    }
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    utteranceInFlightRef.current = false;
    cueGuardUntilRef.current = 0;
    postSpeechCooldownUntilRef.current = 0;
    clearStreamingDraft();
    stopSpeechOutput();
    micOpenRef.current = true;
    setIsMicOpen(true);
    updateStatus("listening");
  }, [clearStreamingDraft, stopSpeechOutput, updateStatus]);

  const handleSendMessage = useCallback(
    async (text: string) => {
      const trimmedCommand = text.trim();
      if (MUTE_KEYWORD_RE.test(trimmedCommand)) {
        if (isOnRef.current) {
          muteMicWithCue();
        }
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
      updateStatus("thinking");

      if (/\b(open|start|launch)?\s*(the\s+)?qr(\s+code)?\s*(scanner|scan)?\b|\bscan\s*(the\s+|a\s+|my\s+)?(qr|barcode)\b|qr\s*(स्कैन|खोल|चला)|स्कैनर\s*खोल/i.test(trimmedCommand)) {
        setIsQrScannerOpen(true);
      }

      try {
        const timezone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        const screenFrame = captureCurrentScreenFrame();
        const res = await authFetch("/api/pee/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          signal: abortController.signal,
          body: JSON.stringify({
            text,
            timezone,
            screenImageBase64: screenFrame?.base64,
            screenMimeType: screenFrame?.mimeType,
            isUploadedPhoto: Boolean(uploadedScreen),
            documentName: attachedDocument?.name,
            documentText: attachedDocument?.text,
            webpageUrl: attachedWebpageUrl || undefined,
            lowBandwidth: isSlowNetworkRef.current,
            stream: true,
          }),
        });
        if (!res.ok) {
          const errData = (await res.json()) as { error?: string };
          throw new Error(errData.error || "Philos could not reply right now.");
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
              setActiveTtsEngine("gemini");
              setErrorMsg(null);
              updateStatus("speaking");
            }
          },
          onEvent: async (ev) => {
            if (ev.type === "error") {
              throw new Error(String(ev.error || "Philos could not reply right now."));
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
              if (ev.userPhoto !== undefined) {
                setUserPhoto((ev.userPhoto as UserIdentityPhoto | null) ?? null);
              }
            }
            if (ev.type === "audio_done") {
              audioFinalized = true;
              setActiveTtsEngine("gemini");
              finishPcmStream(ev.ttsWarning as string | null | undefined);
            }
            if (ev.type === "audio" || ev.type === "single") {
              audioFinalized = true;
              if (typeof ev.nextRetryAt === "number" || ev.nextRetryAt === null) {
                ttsNextRetryAtRef.current = (ev.nextRetryAt as number | null) ?? null;
              }
              await playMaleAudio(
                latestReplyText,
                ev.audioBase64 as string | null | undefined,
                ev.audioMimeType as string | null | undefined,
                ev.emotion as VoiceEmotion | undefined,
                {
                  allowFetch: false,
                  warningMessage: ev.ttsWarning as string | null | undefined,
                  ttsMode: ev.ttsMode as "gemini" | "elevenlabs" | "device_tts" | undefined,
                }
              );
            }
          },
        });
        if (!audioFinalized && isOnRef.current) {
          if (startedPcmStream) {
            finishPcmStream();
          } else {
            updateStatus(micOpenRef.current ? "listening" : "idle");
            resumeUnlimitedListeningRef.current();
          }
        }
      } catch (err) {
        clearStreamingDraft();
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const msg = err instanceof Error ? err.message : "Failed to reach Philos.";
        setErrorMsg(msg);
        if (
          isOnRef.current &&
          !isPausedRef.current &&
          !isServerKeyOrQuotaMessage(msg) &&
          Date.now() - lastBusyCueAtRef.current > 60_000
        ) {
          lastBusyCueAtRef.current = Date.now();
          const spoken = await speakWithBrowserFallback("Abhi Gemini chat server par load hai, thodi der baad try karo.");
          if (!spoken) {
            updateStatus(micOpenRef.current ? "listening" : "idle");
            resumeUnlimitedListeningRef.current();
          }
        } else {
          updateStatus(isOnRef.current ? (micOpenRef.current ? "listening" : "idle") : "off");
          if (isOnRef.current && !isServerKeyOrQuotaMessage(msg)) {
            resumeUnlimitedListeningRef.current();
          }
        }
      }
    },
    [
      attachedDocument,
      attachedWebpageUrl,
      captureCurrentScreenFrame,
      clearStreamingDraft,
      enqueuePcmChunks,
      finishPcmStream,
      muteMicWithCue,
      playMaleAudio,
      readNdjsonStream,
      scheduleStreamingDelta,
      speakWithBrowserFallback,
      stopSpeechOutput,
      unlockAudio,
      updateStatus,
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
      updateStatus("thinking");

      try {
        const timezone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        const res = await authFetch("/api/pee/qr-scan", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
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
              updateStatus("speaking");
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
              setActiveTtsEngine("gemini");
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
                  ttsMode: ev.ttsMode as "gemini" | "elevenlabs" | "device_tts" | undefined,
                }
              );
            }
          },
        });
        if (!audioFinalized && isOnRef.current) {
          if (startedPcmStream) {
            finishPcmStream();
          } else {
            updateStatus("idle");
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
        updateStatus(isOnRef.current ? "idle" : "off");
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
      updateStatus,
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
      updateStatus("thinking");

      try {
        const res = await authFetch("/api/pee/incoming-message", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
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
            { allowFetch: false, warningMessage: data.ttsWarning, ttsMode: data.ttsMode }
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to announce incoming message.";
        setErrorMsg(msg);
        updateStatus(isOnRef.current ? "idle" : "off");
      }
    },
    [playMaleAudio, unlockAudio, updateStatus]
  );

  const handleTriggerLowBatteryAlert = useCallback(
    async (levelOverride?: number) => {
      setErrorMsg(null);
      unlockAudio();
      if (!isOnRef.current) {
        setIsOn(true);
        isOnRef.current = true;
      }
      updateStatus("thinking");

      try {
        const timezone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        const res = await authFetch("/api/pee/battery-alert", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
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
            { allowFetch: false, warningMessage: data.ttsWarning, ttsMode: data.ttsMode }
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to trigger low battery alert.";
        setErrorMsg(msg);
        updateStatus(isOnRef.current ? "idle" : "off");
      }
    },
    [batteryLevel, isCharging, playMaleAudio, unlockAudio, updateStatus]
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
        const res = await authFetch("/api/pee/notifications/pending");
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          items?: Array<{
            peeMessage: ChatMessage;
            audioBase64?: string | null;
            audioMimeType?: string | null;
            ttsMode?: "gemini" | "elevenlabs" | "device_tts";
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
            { allowFetch: false, warningMessage: item.ttsWarning, ttsMode: item.ttsMode }
          );
        }
      } catch {
        // ignore transient poll errors
      }
    };
    const pollIntervalMs = isLowPowerActive ? 15_000 : isSlowNetwork ? 12_000 : 2_500;
    const id = window.setInterval(() => {
      void poll();
    }, pollIntervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [isLowPowerActive, isOn, isSlowNetwork, playMaleAudio, settings.announceIncomingMsgs, status]);

  const processSilentUtterance = useCallback(
    async (utterance: SilentMicUtterance) => {
      if (
        !isOnRef.current ||
        !micOpenRef.current ||
        manualMicPausedRef.current ||
        micBlockedRef.current ||
        utteranceInFlightRef.current ||
        isCuePlayingRef.current ||
        Date.now() < cueGuardUntilRef.current ||
        isSpeechOutputActive()
      ) {
        return;
      }

      // Require clear human vocal speech (reject small knocks, taps, clicks, background murmur)
      if (!hasHumanSpeech(utterance.pcm, utterance.sampleRate)) {
        return;
      }

      utteranceInFlightRef.current = true;

      try {
        const buffer = await utterance.wavBlob.arrayBuffer();
        if (!isOnRef.current || isCuePlayingRef.current || isSpeechOutputActive()) {
          return;
        }
        const base64 = uint8ArrayToBase64(new Uint8Array(buffer));

        // Direct single-turn streaming voice chat (halves latency)
        if (!attachedDocument && !attachedWebpageUrl) {
          setErrorMsg(null);
          setHeardHint(null);
          unlockAudio();
          stopSpeechOutput();
          clearStreamingDraft();

          if (streamAbortRef.current) {
            streamAbortRef.current.abort();
          }
          const abortController = new AbortController();
          streamAbortRef.current = abortController;
          const voiceTimeout = window.setTimeout(() => abortController.abort(), 42000);

          updateStatus("thinking");

          const timezone =
            Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
          const screenFrame = captureCurrentScreenFrame();
          const voiceStartAt = Date.now();

          let res: Response;
          try {
            res = await authFetch("/api/pee/voice-chat", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              signal: abortController.signal,
              body: JSON.stringify({
                audioBase64: base64,
                mimeType: "audio/wav",
                timezone,
                screenImageBase64: screenFrame?.base64,
                screenMimeType: screenFrame?.mimeType,
                isUploadedPhoto: Boolean(uploadedScreen),
                lowBandwidth: isSlowNetworkRef.current,
                stream: true,
              }),
            });
          } finally {
            window.clearTimeout(voiceTimeout);
          }
          const voiceElapsed = Date.now() - voiceStartAt;
          if (voiceElapsed > 6500 && !isSlowNetworkRef.current) {
            setIsSlowNetwork(true);
          } else if (voiceElapsed < 3500 && isSlowNetworkRef.current && !detectSlowNetwork()) {
            setIsSlowNetwork(false);
          }
          if (!res.ok) {
            const errData = (await res.json()) as { error?: string };
            throw new Error(errData.error || "Voice request failed.");
          }

          if (uploadedScreen) {
            setUploadedScreen(null);
          }

          let latestReplyText = "";
          let startedPcmStream = false;
          let audioFinalized = false;
          let abortedOrIgnored = false;

          await readNdjsonStream(res, {
            onAudioBatch: (chunks) => {
              enqueuePcmChunks(chunks);
              if (!startedPcmStream) {
                startedPcmStream = true;
                setActiveTtsEngine("gemini");
                setErrorMsg(null);
                updateStatus("speaking");
              }
            },
            onEvent: async (ev) => {
              if (ev.type === "error") {
                throw new Error(String(ev.error || "Philos could not reply right now."));
              }
              if (ev.type === "no_speech") {
                abortedOrIgnored = true;
                if (isOnRef.current) {
                  updateStatus(micOpenRef.current ? "listening" : "idle");
                } else {
                  updateStatus("off");
                }
                return;
              }
              if (ev.type === "mute" || ev.type === "shush") {
                abortedOrIgnored = true;
                utteranceInFlightRef.current = false;
                muteMicWithCue();
                return;
              }
              if (ev.type === "reply_start") {
                const userMessage = ev.userMessage as ChatMessage;
                const peeMessageId = String(ev.peeMessageId);
                if (
                  userMessage?.text &&
                  /\b(open|start|launch)?\s*(the\s+)?qr(\s+code)?\s*(scanner|scan)?\b|\bscan\s*(the\s+|a\s+|my\s+)?(qr|barcode)\b|(?:qr|क्यूआर|କ୍ୟୁଆର୍)\s*(?:स्कैन|खोल|चला|ସ୍କାନ୍|ଖୋଲ)|(?:स्कैनर|स्कैन)\s*(?:खोल|करो)/i.test(
                    userMessage.text
                  )
                ) {
                  setIsQrScannerOpen(true);
                }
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
                const peeMessage = ev.peeMessage as ChatMessage;
                latestReplyText = peeMessage.text;
                clearStreamingDraft();
                setMessages((prev) => [...prev, peeMessage]);
                if (peeMessage.qrActionTriggered) {
                  setIsQrScannerOpen(true);
                }
                if (Array.isArray(ev.memories)) setMemories(ev.memories as MemoryItem[]);
                if (Array.isArray(ev.actionLogs)) setActionLogs(ev.actionLogs as PhoneAction[]);
                if (ev.settings) setSettings(ev.settings as PeeSettings);
                if (ev.userPhoto !== undefined) {
                  setUserPhoto((ev.userPhoto as UserIdentityPhoto | null) ?? null);
                }
              }
              if (ev.type === "audio_done") {
                audioFinalized = true;
                setActiveTtsEngine("gemini");
                finishPcmStream(ev.ttsWarning as string | null | undefined);
              }
              if (ev.type === "audio" || ev.type === "single") {
                audioFinalized = true;
                if (typeof ev.nextRetryAt === "number" || ev.nextRetryAt === null) {
                  ttsNextRetryAtRef.current = (ev.nextRetryAt as number | null) ?? null;
                }
                await playMaleAudio(
                  latestReplyText,
                  ev.audioBase64 as string | null | undefined,
                  ev.audioMimeType as string | null | undefined,
                  ev.emotion as VoiceEmotion | undefined,
                  {
                    allowFetch: false,
                    warningMessage: ev.ttsWarning as string | null | undefined,
                    ttsMode: ev.ttsMode as "gemini" | "elevenlabs" | "device_tts" | undefined,
                  }
                );
              }
            },
          });

          if (!abortedOrIgnored && !audioFinalized && isOnRef.current) {
            if (startedPcmStream) {
              finishPcmStream();
            } else {
              updateStatus(micOpenRef.current ? "listening" : "idle");
              resumeUnlimitedListeningRef.current();
            }
          }
          return;
        }

        // Attached doc/webpage uses transcribe -> handleSendMessage
        const res = await authFetch("/api/pee/transcribe", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ audioBase64: base64, mimeType: "audio/wav" }),
        });
        const data = (await res.json()) as { text?: string; error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Transcription failed.");
        }

        const transcript = String(data.text || "").trim();
        if (!transcript) {
          updateStatus(isOnRef.current ? (micOpenRef.current ? "listening" : "idle") : "off");
          return;
        }

        if (MUTE_KEYWORD_RE.test(transcript)) {
          utteranceInFlightRef.current = false;
          muteMicWithCue();
          return;
        }

        await handleSendMessage(transcript);
      } catch (err) {
        clearStreamingDraft();
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const msg = err instanceof Error ? err.message : "Could not process voice.";
        setErrorMsg(msg);
        if (
          isOnRef.current &&
          !isPausedRef.current &&
          !isServerKeyOrQuotaMessage(msg) &&
          Date.now() - lastBusyCueAtRef.current > 60_000
        ) {
          lastBusyCueAtRef.current = Date.now();
          const spoken = await speakWithBrowserFallback("Abhi Gemini chat server par load hai, thodi der baad try karo.");
          if (!spoken) {
            updateStatus(micOpenRef.current ? "listening" : "idle");
            resumeUnlimitedListeningRef.current();
          }
        } else {
          updateStatus(isOnRef.current ? (micOpenRef.current ? "listening" : "idle") : "off");
          if (isOnRef.current && !isServerKeyOrQuotaMessage(msg)) {
            resumeUnlimitedListeningRef.current();
          }
        }
      } finally {
        utteranceInFlightRef.current = false;
      }
    },
    [
      attachedDocument,
      attachedWebpageUrl,
      captureCurrentScreenFrame,
      clearStreamingDraft,
      enqueuePcmChunks,
      finishPcmStream,
      handleSendMessage,
      isSpeechOutputActive,
      muteMicWithCue,
      playMaleAudio,
      readNdjsonStream,
      scheduleStreamingDelta,
      speakWithBrowserFallback,
      stopSpeechOutput,
      unlockAudio,
      updateStatus,
      uploadedScreen,
    ]
  );

  // Silent Web Audio listener: zero Android/browser tone; stays active even when screen turns off
  const startSilentListening = useCallback(
    async (existingStream?: MediaStream): Promise<boolean> => {
      const stopUnusedStream = () => {
        if (existingStream) {
          existingStream.getTracks().forEach((t) => t.stop());
        }
      };

      if (!isOnRef.current || !micOpenRef.current || !isSilentMicSupported() || micBlockedRef.current) {
        stopUnusedStream();
        return false;
      }
      if (silentMicRef.current?.isActive()) {
        stopUnusedStream();
        void silentMicRef.current.resume();
        setIsListening(true);
        updateStatus("listening");
        return true;
      }

      // Deduplicate concurrent callers (e.g. activateMicSession + React useEffect)
      // so a second call never cancels the in-flight getUserMedia request.
      if (silentMicStartPromiseRef.current) {
        stopUnusedStream();
        return silentMicStartPromiseRef.current;
      }

      lastMicErrorRef.current = null;
      const mySeq = ++silentMicSeqRef.current;
      const sharedCtx = ensureAudioContext() ?? undefined;

      const startPromise = (async (): Promise<boolean> => {
        try {
          const controller = await startSilentMicListener({
            audioContext: sharedCtx,
            existingStream,
            shouldPauseCapture: () =>
              !isOnRef.current ||
              !micOpenRef.current ||
              utteranceInFlightRef.current ||
              isCuePlayingRef.current ||
              Date.now() < cueGuardUntilRef.current,
            isAiSpeaking: () =>
              isOnRef.current &&
              micOpenRef.current &&
              !isCuePlayingRef.current &&
              Date.now() >= cueGuardUntilRef.current &&
              isAudioPlayingNow(),
            onBargeIn: () => handleBargeIn(),
            onUtterance: (utterance) => processSilentUtterance(utterance),
            onAudioLevel: (level, bands) => {
              if (!isAudioPlayingNow() && statusRef.current !== "speaking") {
                visualizerEnergyRef.current = {
                  level,
                  bands,
                  source: level > 0.025 ? "mic" : "idle",
                };
              }
            },
            onPermissionDenied: () => {
              micBlockedRef.current = true;
              silentMicRef.current = null;
              setIsListening(false);
            },
            onError: (err) => {
              lastMicErrorRef.current = err?.message || null;
              silentMicRef.current = null;
              setIsListening(false);
              if (
                isOnRef.current &&
                micOpenRef.current &&
                !manualMicPausedRef.current &&
                !micBlockedRef.current
              ) {
                const delayMs = Math.min(2500, 450 * Math.pow(2, micRetryCountRef.current));
                micRetryCountRef.current = Math.min(3, micRetryCountRef.current + 1);
                if (micRestartTimerRef.current !== null) {
                  window.clearTimeout(micRestartTimerRef.current);
                }
                micRestartTimerRef.current = window.setTimeout(() => {
                  micRestartTimerRef.current = null;
                  if (
                    isOnRef.current &&
                    micOpenRef.current &&
                    !manualMicPausedRef.current &&
                    !micBlockedRef.current
                  ) {
                    void startSilentListening();
                  }
                }, delayMs);
              }
            },
          });

          if (silentMicSeqRef.current !== mySeq || !isOnRef.current || !micOpenRef.current) {
            controller?.stop();
            return false;
          }

          if (!controller) {
            setIsListening(false);
            return false;
          }

          micRetryCountRef.current = 0;
          lastMicErrorRef.current = null;
          silentMicRef.current = controller;
          setIsListening(true);
          updateStatus(micOpenRef.current ? "listening" : "idle");
          return true;
        } finally {
          if (silentMicSeqRef.current === mySeq) {
            silentMicStartPromiseRef.current = null;
          }
        }
      })();

      silentMicStartPromiseRef.current = startPromise;
      return startPromise;
    },
    [
      ensureAudioContext,
      handleBargeIn,
      isAudioPlayingNow,
      processSilentUtterance,
      updateStatus,
    ]
  );

  useEffect(() => {
    resumeUnlimitedListeningRef.current = () => {
      if (!isOnRef.current || !micOpenRef.current || manualMicPausedRef.current || micBlockedRef.current) {
        return;
      }
      if (silentMicRef.current?.isActive()) {
        void silentMicRef.current.resume();
        if (!isCuePlayingRef.current && statusRef.current !== "thinking") {
          updateStatus("listening");
        }
        return;
      }
      if (micRestartTimerRef.current !== null) {
        window.clearTimeout(micRestartTimerRef.current);
      }
      micRestartTimerRef.current = window.setTimeout(() => {
        micRestartTimerRef.current = null;
        if (isOnRef.current && micOpenRef.current && !manualMicPausedRef.current && !micBlockedRef.current) {
          void startSilentListening();
        }
      }, 60);
    };
  }, [startSilentListening, updateStatus]);

  // Run microphone listener only when Live or Mic button is actively turned on
  useEffect(() => {
    if (!isOn || !isMicOpen) {
      stopListening();
      if (!isOn) {
        stopKeepAliveAudio();
      }
      return;
    }
    startKeepAliveAudio();
    if (!silentMicRef.current?.isActive() && !micBlockedRef.current) {
      void startSilentListening();
    }
  }, [isMicOpen, isOn, startKeepAliveAudio, startSilentListening, stopKeepAliveAudio, stopListening]);

  // Background watchdog keeps silent audio keepalive, AudioContext, and mic capture alive while mic is actively on
  useEffect(() => {
    if (!isOn || !isMicOpen) return;
    const id = window.setInterval(() => {
      if (!isOnRef.current || !micOpenRef.current) return;
      startKeepAliveAudio();
      if (audioCtxRef.current?.state === "suspended") {
        void audioCtxRef.current.resume().catch(() => undefined);
      }
      if (silentMicRef.current?.isActive()) {
        void silentMicRef.current.resume();
      } else if (
        !manualMicPausedRef.current &&
        !micBlockedRef.current &&
        micRestartTimerRef.current === null
      ) {
        void startSilentListening();
      }
    }, 2500);
    return () => window.clearInterval(id);
  }, [isMicOpen, isOn, startKeepAliveAudio, startSilentListening]);

  useEffect(() => {
    return () => {
      stopListening();
      stopKeepAliveAudio();
      if (keepAliveUrlRef.current) {
        URL.revokeObjectURL(keepAliveUrlRef.current);
        keepAliveUrlRef.current = null;
      }
    };
  }, [stopKeepAliveAudio, stopListening]);

  const acquireBackgroundSession = useCallback(async () => {
    if (isOnRef.current) {
      startKeepAliveAudio();
    }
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
        title: "Philos Active",
        artist: "For Goutam · Male Voice",
        album: "Background Voice Mode",
      });
      navigator.mediaSession.playbackState = isOnRef.current ? "playing" : "none";
      navigator.mediaSession.setActionHandler("play", () => {
        if (isOnRef.current) {
          startKeepAliveAudio();
          openMicWithCue();
          void startSilentListening();
        }
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        if (isOnRef.current) {
          muteMicWithCue();
        }
      });
    }
  }, [muteMicWithCue, openMicWithCue, startKeepAliveAudio, startSilentListening]);

  // Keep mic, keepalive audio, and wake lock active across screen-off and tab visibility transitions while mic is on
  useEffect(() => {
    const handleVisibility = () => {
      if (!isOnRef.current || !micOpenRef.current) return;
      startKeepAliveAudio();
      if (audioCtxRef.current?.state === "suspended") {
        void audioCtxRef.current.resume().catch(() => undefined);
      }
      if (silentMicRef.current?.isActive()) {
        void silentMicRef.current.resume();
      } else if (!manualMicPausedRef.current && !micBlockedRef.current) {
        void startSilentListening();
      }
      if (document.visibilityState === "visible" && !wakeLockRef.current) {
        void acquireBackgroundSession();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [acquireBackgroundSession, startKeepAliveAudio, startSilentListening]);

  const releaseBackgroundSession = useCallback(async () => {
    stopKeepAliveAudio();
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // ignore
      }
      wakeLockRef.current = null;
    }
    setWakeLockActive(false);
  }, [stopKeepAliveAudio]);

  const checkMicPermissionState = useCallback(async (): Promise<
    "granted" | "prompt" | "denied" | "unsupported"
  > => {
    if (!isSilentMicSupported()) {
      return "unsupported";
    }
    try {
      if (navigator.permissions && typeof navigator.permissions.query === "function") {
        const result = await navigator.permissions.query({
          name: "microphone" as PermissionName,
        });
        if (result.state === "granted") return "granted";
        if (result.state === "denied") return "denied";
        return "prompt";
      }
    } catch {
      // Some mobile browsers throw when querying microphone permission
    }
    return "prompt";
  }, []);

  const activateMicSession = useCallback(
    async (openLiveScreen: boolean, existingStream?: MediaStream): Promise<boolean> => {
      setErrorMsg(null);
      lastMicErrorRef.current = null;
      unlockAudio();
      stopSpeechOutput();
      clearStreamingDraft();
      isPausedRef.current = false;
      isCuePlayingRef.current = false;
      utteranceInFlightRef.current = false;
      manualMicPausedRef.current = false;
      micBlockedRef.current = false;
      micRetryCountRef.current = 0;
      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
        streamAbortRef.current = null;
      }

      if (openLiveScreen) {
        setIsSettingsOpen(false);
        setIsLiveOpen(true);
      }

      micOpenRef.current = true;
      isOnRef.current = true;
      startKeepAliveAudio();
      void acquireBackgroundSession();

      const started = await startSilentListening(existingStream);
      if (!started) {
        if (micRestartTimerRef.current !== null) {
          window.clearTimeout(micRestartTimerRef.current);
          micRestartTimerRef.current = null;
        }
        micOpenRef.current = false;
        setIsMicOpen(false);
        setIsOn(false);
        isOnRef.current = false;
        updateStatus("off");
        stopKeepAliveAudio();
        if (openLiveScreen) setIsLiveOpen(false);
        if (micBlockedRef.current) {
          setMicPermissionModal({
            mode: "denied",
            target: openLiveScreen ? "live" : "home",
            reason: detectMicBlockReason(),
          });
        } else {
          setErrorMsg(
            lastMicErrorRef.current ||
              "Could not start the microphone. Please check your device microphone and try again."
          );
        }
        return false;
      }

      setIsMicOpen(true);
      setIsOn(true);
      updateStatus("listening");
      return true;
    },
    [
      acquireBackgroundSession,
      clearStreamingDraft,
      startKeepAliveAudio,
      startSilentListening,
      stopKeepAliveAudio,
      stopSpeechOutput,
      unlockAudio,
      updateStatus,
    ]
  );

  // Sync automatically if the user changes Microphone from Block -> Allow in browser settings
  useEffect(() => {
    if (
      typeof navigator === "undefined" ||
      !navigator.permissions ||
      typeof navigator.permissions.query !== "function"
    ) {
      return;
    }
    let permStatus: PermissionStatus | null = null;
    let cancelled = false;
    const handlePermChange = () => {
      if (!permStatus) return;
      if (permStatus.state === "granted") {
        micBlockedRef.current = false;
        setMicPermissionModal((prev) =>
          prev?.mode === "denied" ? { mode: "prompt", target: prev.target } : prev
        );
      } else if (permStatus.state === "prompt") {
        micBlockedRef.current = false;
        setMicPermissionModal((prev) =>
          prev?.mode === "denied" ? { mode: "prompt", target: prev.target } : prev
        );
      }
    };
    void navigator.permissions
      .query({ name: "microphone" as PermissionName })
      .then((res) => {
        if (cancelled) return;
        permStatus = res;
        permStatus.addEventListener?.("change", handlePermChange);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      permStatus?.removeEventListener?.("change", handlePermChange);
    };
  }, []);

  const handleCopyAppLink = useCallback(async () => {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedAppLink(true);
      window.setTimeout(() => setCopiedAppLink(false), 2000);
    } catch {
      // Fallback for restricted WebViews
      try {
        const input = document.createElement("textarea");
        input.value = window.location.href;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
        setCopiedAppLink(true);
        window.setTimeout(() => setCopiedAppLink(false), 2000);
      } catch {
        // ignore copy errors
      }
    }
  }, []);

  const handleGrantMicrophonePermission = useCallback(async () => {
    const target = micPermissionModal?.target ?? "home";
    if (!isSilentMicSupported()) {
      setMicPermissionModal({ mode: "unsupported", target });
      return;
    }
    setRequestingMicPerm(true);
    setErrorMsg(null);
    try {
      // Call getUserMedia FIRST inside the click gesture before unlocking AudioContext
      const grantedStream = await acquireMicrophoneStream();
      unlockAudio();
      // Pass the already-granted MediaStream directly so hardware mic isn't reopened twice
      micBlockedRef.current = false;
      setMicPermissionModal(null);
      await activateMicSession(target === "live", grantedStream);
    } catch (err) {
      const domErr = err as { name?: string };
      if (
        domErr?.name === "NotAllowedError" ||
        domErr?.name === "PermissionDeniedError" ||
        domErr?.name === "SecurityError"
      ) {
        micBlockedRef.current = true;
        setMicPermissionModal({
          mode: "denied",
          target,
          reason: detectMicBlockReason(err),
        });
      } else if (
        domErr?.name === "NotFoundError" ||
        domErr?.name === "DevicesNotFoundError"
      ) {
        setMicPermissionModal(null);
        setErrorMsg("No microphone found on this device.");
      } else if (
        domErr?.name === "NotReadableError" ||
        domErr?.name === "TrackStartError"
      ) {
        setMicPermissionModal(null);
        setErrorMsg(
          "Microphone is busy in another app. Close it and try again."
        );
      } else {
        setMicPermissionModal(null);
        setErrorMsg(
          "Could not access microphone. Please check your device microphone and try again."
        );
      }
    } finally {
      setRequestingMicPerm(false);
    }
  }, [activateMicSession, micPermissionModal, unlockAudio]);

  const handleTogglePower = useCallback(async () => {
    setErrorMsg(null);

    if (isOn) {
      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
        streamAbortRef.current = null;
      }
      isPausedRef.current = false;
      isCuePlayingRef.current = false;
      utteranceInFlightRef.current = false;
      clearStreamingDraft();
      micOpenRef.current = false;
      setIsMicOpen(false);
      setIsOn(false);
      isOnRef.current = false;
      updateStatus("off");
      stopSpeechOutput();
      stopListening();
      await releaseBackgroundSession();
      return;
    }

    await activateMicSession(false);
  }, [
    activateMicSession,
    clearStreamingDraft,
    isOn,
    releaseBackgroundSession,
    stopListening,
    stopSpeechOutput,
    updateStatus,
  ]);

  const handleOpenLive = useCallback(async () => {
    setIsSettingsOpen(false);
    setErrorMsg(null);
    if (!isSilentMicSupported()) {
      setMicPermissionModal({ mode: "unsupported", target: "live" });
      return;
    }
    const perm = await checkMicPermissionState();
    if (perm === "granted") {
      await activateMicSession(true);
      return;
    }
    setMicPermissionModal({
      mode: perm === "denied" ? "denied" : "prompt",
      target: "live",
      reason: perm === "denied" ? detectMicBlockReason() : undefined,
    });
  }, [activateMicSession, checkMicPermissionState]);

  const handleCloseLive = useCallback(async () => {
    setIsLiveOpen(false);
    if (isOnRef.current) {
      await handleTogglePower();
    }
  }, [handleTogglePower]);

  const handleToggleLiveMicMute = useCallback(() => {
    if (micOpenRef.current) {
      muteMicWithCue();
      return;
    }
    if (!isSilentMicSupported()) {
      setMicPermissionModal({ mode: "unsupported", target: "live" });
      return;
    }
    void checkMicPermissionState().then((perm) => {
      if (perm !== "granted") {
        setMicPermissionModal({
          mode: perm === "denied" ? "denied" : "prompt",
          target: "live",
          reason: perm === "denied" ? detectMicBlockReason() : undefined,
        });
        return;
      }
      if (!isOnRef.current) {
        void activateMicSession(true);
        return;
      }
      manualMicPausedRef.current = false;
      openMicWithCue();
      resumeUnlimitedListeningRef.current();
    });
  }, [activateMicSession, checkMicPermissionState, muteMicWithCue, openMicWithCue]);

  const handleToggleHomeMic = useCallback(async () => {
    if (isOnRef.current && micOpenRef.current) {
      muteMicWithCue();
      return;
    }
    setErrorMsg(null);
    if (!isSilentMicSupported()) {
      setMicPermissionModal({ mode: "unsupported", target: "home" });
      return;
    }
    const perm = await checkMicPermissionState();
    if (perm === "granted") {
      if (!isOnRef.current) {
        await activateMicSession(false);
        return;
      }
      unlockAudio();
      manualMicPausedRef.current = false;
      openMicWithCue();
      resumeUnlimitedListeningRef.current();
      return;
    }
    setMicPermissionModal({
      mode: perm === "denied" ? "denied" : "prompt",
      target: "home",
      reason: perm === "denied" ? detectMicBlockReason() : undefined,
    });
  }, [activateMicSession, checkMicPermissionState, muteMicWithCue, openMicWithCue, unlockAudio]);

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
    const res = await authFetch("/api/pee/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.settings) setSettings(data.settings);
    }
  }, [authFetch]);

  const handleAddMemory = useCallback(
    async (fact: string, category: MemoryItem["category"] | "auto") => {
      const res = await authFetch("/api/pee/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fact, category }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.memories)) setMemories(data.memories);
      }
    },
    [authFetch]
  );

  const handleDeleteMemory = useCallback(async (id: string) => {
    const res = await authFetch(`/api/pee/memories/${id}`, { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.memories)) setMemories(data.memories);
    }
  }, [authFetch]);

  const handleTriggerApp = useCallback(
    async (payload: {
      appName: string;
      actionType: PhoneAction["actionType"];
      targetQuery?: string;
      messageText?: string;
      summary: string;
    }) => {
      const res = await authFetch("/api/pee/apps/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.actionLogs)) setActionLogs(data.actionLogs);
      }
    },
    [authFetch]
  );

  const handleResetChat = useCallback(async () => {
    const res = await authFetch("/api/pee/reset-chat", { method: "POST" });
    if (res.ok) {
      setMessages([]);
    }
  }, [authFetch]);

  const handleAddCustomCricketRule = useCallback(
    async (payload: { title: string; category: string; details: string }) => {
      const res = await authFetch("/api/pee/cricket-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.customCricketRules)) {
          setCustomCricketRules(data.customCricketRules);
        }
      }
    },
    [authFetch]
  );

  const handleDeleteCustomCricketRule = useCallback(async (id: string) => {
    const res = await authFetch(`/api/pee/cricket-rules/${id}`, { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.customCricketRules)) {
        setCustomCricketRules(data.customCricketRules);
      }
    }
  }, [authFetch]);

  const handleUpdateApiKey = useCallback(
    async (nextKey: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await authFetch("/api/auth/api-key", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ apiKey: nextKey }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          user?: AuthUser;
          error?: string;
        };
        if (!res.ok || !data.user) {
          return { ok: false, error: data.error || "Could not update API key." };
        }
        setAuthUser(data.user);
        setErrorMsg(null);
        cueAudioCacheRef.current = {};
        cuesPreloadedRef.current = false;
        ttsNextRetryAtRef.current = null;
        setActiveTtsEngine("gemini");
        void preloadVoiceCues(true);
        return { ok: true };
      } catch {
        return { ok: false, error: "Could not reach the server. Please try again." };
      }
    },
    [authFetch, preloadVoiceCues]
  );

  const handleClearMemory = useCallback(async () => {
    const res = await authFetch("/api/pee/clear-memory", { method: "POST" });
    if (res.ok) {
      setMemories([]);
      setMessages([]);
      setStreamingMessage(null);
      setActionLogs([]);
      setUserPhoto(null);
      setCustomCricketRules([]);
      showHeardHint("Your personal memory has been cleared.", 3500);
    } else {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      setErrorMsg(errData.error || "Could not clear your memory.");
    }
  }, [authFetch, showHeardHint]);

  const handleAuthenticated = useCallback(
    (payload: { token: string; user: AuthUser; claimedLegacyMemory?: boolean }) => {
      setMemories([]);
      setMessages([]);
      setStreamingMessage(null);
      setActionLogs([]);
      setCustomCricketRules([]);
      setUserPhoto(null);
      setErrorMsg(null);
      cueAudioCacheRef.current = {};
      cuesPreloadedRef.current = false;
      ttsNextRetryAtRef.current = null;
      authTokenRef.current = payload.token;
      setAuthToken(payload.token);
      setAuthUser(payload.user);
      setAuthBootstrap({ hasUsers: true, legacyMemoryAvailable: false });
      if (payload.claimedLegacyMemory) {
        showHeardHint("Your existing saved memory has been moved to your private account.", 5000);
      }
    },
    [showHeardHint]
  );

  const handleLogout = useCallback(async () => {
    const token = authTokenRef.current;
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    stopListening();
    stopSpeechOutput();
    clearStreamingDraft();
    cueAudioCacheRef.current = {};
    cuesPreloadedRef.current = false;
    ttsNextRetryAtRef.current = null;
    if (token) {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setIsLiveOpen(false);
    setIsSettingsOpen(false);
    clearLocalSessionState();
    void refreshAuthStatus();
  }, [clearLocalSessionState, clearStreamingDraft, refreshAuthStatus, stopListening, stopSpeechOutput]);

  if (serverStatus !== "ready") {
    return (
      <ServerWakeScreen
        state={serverStatus}
        onRetry={handleRetryServerCheck}
      />
    );
  }

  if (!authToken || !authUser) {
    if (!authReady) {
      return (
        <ServerWakeScreen
          state="waking"
          onRetry={() => void refreshAuthStatus()}
        />
      );
    }
    return (
      <AuthScreen
        legacyMemoryAvailable={authBootstrap.legacyMemoryAvailable}
        hasUsers={authBootstrap.hasUsers}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="relative min-h-dvh bg-black text-[#f4f4f5]">
      {/* Single small round Settings button in top-right corner */}
      {!isSettingsOpen && !isLiveOpen && (
        <button
          type="button"
          onClick={() => setIsSettingsOpen(true)}
          aria-label="Open Settings"
          title="Settings"
          className="fixed top-3 right-3 z-30 w-10 h-10 rounded-full bg-[#171717] hover:bg-[#242424] border border-white/12 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <Settings className="w-[18px] h-[18px]" />
        </button>
      )}

      {!isSettingsOpen ? (
        <main className="relative z-10 w-full min-h-dvh bg-black">
          <AssistantView
            isOn={isOn}
            isMicOpen={isMicOpen}
            status={status}
            messages={messages}
            streamingMessage={streamingMessage}
            settings={settings}
            heardHint={heardHint}
            errorMsg={errorMsg}
            screenMode={screenMode}
            screenStream={screenStream}
            screenVideoRef={screenVideoRef}
            uploadedScreen={uploadedScreen}
            onToggleMic={() => void handleToggleHomeMic()}
            onOpenLive={() => void handleOpenLive()}
            onSendMessage={handleSendMessage}
            onReplayVoice={handleReplayVoice}
            onToggleScreenShare={handleToggleScreenShare}
            onSelectScreenImage={handleSelectScreenImage}
            onClearUploadedScreen={handleClearUploadedScreen}
            onOpenQrScanner={() => setIsQrScannerOpen(true)}
            attachedDocument={attachedDocument}
            attachedWebpageUrl={attachedWebpageUrl}
            userPhoto={userPhoto}
            onSaveUserPhoto={handleSaveUserPhoto}
          />
        </main>
      ) : (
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
          username={authUser.username}
          hasApiKey={authUser.hasApiKey}
          maskedApiKey={authUser.maskedApiKey}
          onUpdateApiKey={handleUpdateApiKey}
          onClearMemory={handleClearMemory}
          onLogout={handleLogout}
          onResetChat={handleResetChat}
          onClose={() => {
            setIsSettingsOpen(false);
            setActiveTab("assistant");
          }}
          memories={memories}
          onAddMemory={handleAddMemory}
          onDeleteMemory={handleDeleteMemory}
          userPhoto={userPhoto}
          onSaveUserPhoto={handleSaveUserPhoto}
          onDeleteUserPhoto={handleDeleteUserPhoto}
          actionLogs={actionLogs}
          onTriggerApp={handleTriggerApp}
          customCricketRules={customCricketRules}
          onAddCustomCricketRule={handleAddCustomCricketRule}
          onDeleteCustomCricketRule={handleDeleteCustomCricketRule}
          onPlayVoice={(text) => handleReplayVoice(text, "warm")}
          onAskPi={(prompt) => {
            setIsSettingsOpen(false);
            setActiveTab("assistant");
            void handleSendMessage(prompt);
          }}
        />
      )}

      {isLiveOpen && (
        <LiveVoiceScreen
          isMicOpen={isMicOpen}
          status={status}
          settings={settings}
          heardHint={heardHint}
          errorMsg={errorMsg}
          screenMode={screenMode}
          screenStream={screenStream}
          screenVideoRef={screenVideoRef}
          uploadedScreen={uploadedScreen}
          attachedDocument={attachedDocument}
          attachedWebpageUrl={attachedWebpageUrl}
          energyRef={visualizerEnergyRef}
          userPhoto={userPhoto}
          onToggleMicMute={handleToggleLiveMicMute}
          onClose={() => void handleCloseLive()}
          onSendMessage={handleSendMessage}
          onToggleScreenShare={handleToggleScreenShare}
          onSelectScreenImage={handleSelectScreenImage}
          onClearUploadedScreen={handleClearUploadedScreen}
          onOpenQrScanner={() => setIsQrScannerOpen(true)}
          onSaveUserPhoto={handleSaveUserPhoto}
        />
      )}

      <QrScannerModal
        isOpen={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        onDecoded={(qrText) => void handleQrDecoded(qrText)}
      />

      {micPermissionModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mic-permission-title"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-[24px] bg-[#111111] border border-white/12 p-6 text-center space-y-5">
            <div className="mx-auto w-14 h-14 rounded-full bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
              {micPermissionModal.mode === "denied" ||
              micPermissionModal.mode === "unsupported" ? (
                <MicOff className="w-6 h-6" />
              ) : (
                <Mic className="w-6 h-6" />
              )}
            </div>

            <div className="space-y-2">
              <h2
                id="mic-permission-title"
                className="font-display text-lg font-semibold text-white"
              >
                {micPermissionModal.mode === "denied"
                  ? micPermissionModal.reason === "in_app" ||
                    micPermissionModal.reason === "iframe"
                    ? "Open in Chrome or Safari"
                    : "Microphone Blocked"
                  : micPermissionModal.mode === "unsupported"
                  ? "Microphone Not Available"
                  : "Microphone Permission"}
              </h2>
              <p className="text-sm text-zinc-300 leading-relaxed">
                {micPermissionModal.mode === "denied"
                  ? micPermissionModal.reason === "insecure"
                    ? "Microphone requires a secure HTTPS link. Please open this app using https://."
                    : micPermissionModal.reason === "in_app"
                    ? "This built-in app browser blocks the microphone. Tap Copy Link below and open it directly in Chrome or Safari."
                    : micPermissionModal.reason === "iframe"
                    ? "This preview window blocks microphone access. Open the app directly in Chrome or Safari, then tap Mic."
                    : "Microphone access is blocked in your browser. Tap the lock or settings icon in your address bar, set Microphone to Allow, then tap Try Again."
                  : micPermissionModal.mode === "unsupported"
                  ? "This browser does not support microphone capture. Please use Chrome or Safari over HTTPS."
                  : "Allow microphone access so Philos can listen to your voice when you tap Mic or Live."}
              </p>
            </div>

            {micPermissionModal.mode === "denied" && (
              <div className="flex flex-col gap-2">
                {isEmbeddedInIframe() && typeof window !== "undefined" && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[42px] px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-medium text-white inline-flex items-center justify-center"
                  >
                    Open in New Tab
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopyAppLink()}
                  className="w-full min-h-[42px] px-4 py-2 rounded-full bg-[#1c1c1e] hover:bg-[#27272a] border border-white/12 text-sm font-medium text-emerald-300 cursor-pointer"
                >
                  {copiedAppLink ? "Link Copied!" : "Copy App Link"}
                </button>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={requestingMicPerm}
                onClick={() => setMicPermissionModal(null)}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-full bg-[#1c1c1e] hover:bg-[#27272a] border border-white/12 text-sm font-medium text-zinc-200 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              {micPermissionModal.mode !== "unsupported" && (
                <button
                  type="button"
                  disabled={requestingMicPerm}
                  onClick={() => void handleGrantMicrophonePermission()}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-full bg-[#10b981] hover:bg-[#34d399] text-sm font-semibold text-black cursor-pointer disabled:opacity-60"
                >
                  {requestingMicPerm
                    ? "Requesting..."
                    : micPermissionModal.mode === "denied"
                    ? "Try Again"
                    : "Allow Mic"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
