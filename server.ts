import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, ThinkingLevel, Type, type FunctionDeclaration } from "@google/genai";

dotenv.config();

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "pee-store.json");

interface MemoryItem {
  id: string;
  fact: string;
  category: "personal" | "preference" | "task" | "location" | "other";
  createdAt: string;
}

interface PhoneAction {
  id: string;
  appName: string;
  packageName: string;
  actionType: "open_app" | "send_message" | "play_media" | "search" | "set_alarm" | "call" | "toggle_setting";
  summary: string;
  steps: string[];
  uriScheme: string;
  timestamp: string;
}

type VoiceEmotion = "playful" | "serious" | "warm";
type VoiceEmotionMode = "auto" | "playful" | "serious";

interface IncomingNotificationMeta {
  sender: string;
  appName: string;
  preview?: string;
}

type SuggestedActionKind =
  | "schedule_meeting"
  | "send_message"
  | "auto_reply"
  | "set_alarm"
  | "save_memory"
  | "play_media"
  | "call"
  | "open_maps"
  | "scan_qr";

interface SuggestedAction {
  id: string;
  kind: SuggestedActionKind;
  label: string;
  sublabel?: string;
  prompt: string;
  targetName?: string;
  appName?: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "pee";
  text: string;
  timestamp: string;
  emotion?: VoiceEmotion;
  hasScreenView?: boolean;
  incomingNotification?: IncomingNotificationMeta;
  actions?: PhoneAction[];
  memorySaved?: string[];
  suggestedActions?: SuggestedAction[];
  qrPayload?: string;
  qrActionTriggered?: boolean;
}

type HudPaletteMode = "auto" | "morning" | "day" | "sunset" | "night" | "fixed";
type LowPowerMode = "auto" | "on" | "off";

interface PeeSettings {
  voiceName: "Fenrir" | "Puck" | "Charon";
  banterLevel: "playful" | "chill";
  banterIntensity: number;
  continuousListen: boolean;
  alwaysOnMic: boolean;
  unlimitedTalk: boolean;
  lowPowerMode: LowPowerMode;
  language: "hi" | "en";
  ttsProvider: "gemini" | "elevenlabs";
  voiceEmotion: VoiceEmotionMode;
  hudPaletteMode: HudPaletteMode;
  announceIncomingMsgs: boolean;
  autoReplyEnabled: boolean;
  timezone: string;
}

interface PeeStore {
  memories: MemoryItem[];
  messages: ChatMessage[];
  actionLogs: PhoneAction[];
  settings: PeeSettings;
}

const TWO_DAYS_MS = 48 * 60 * 60 * 1000;

function pruneToLastTwoDays(messages: ChatMessage[]): ChatMessage[] {
  const cutoff = Date.now() - TWO_DAYS_MS;
  return messages
    .filter((m) => {
      const ts = new Date(m.timestamp).getTime();
      return Number.isFinite(ts) && ts >= cutoff;
    })
    .slice(-400);
}

const DEFAULT_STORE: PeeStore = {
  memories: [
    {
      id: "mem-default-1",
      fact: "गौतम (Goutam) मेरा सबसे अच्छा दोस्त है।",
      category: "personal",
      createdAt: new Date().toISOString(),
    },
  ],
  messages: [],
  actionLogs: [],
  settings: {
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
    timezone: "Asia/Kolkata",
  },
};

interface PendingAnnouncement {
  peeMessage: ChatMessage;
  audioBase64: string | null;
  audioMimeType: string;
  emotion: VoiceEmotion;
  ttsWarning?: string | null;
}

const pendingAnnouncements: PendingAnnouncement[] = [];

function isValidHudPaletteMode(val: unknown): val is HudPaletteMode {
  return (
    val === "auto" ||
    val === "morning" ||
    val === "day" ||
    val === "sunset" ||
    val === "night" ||
    val === "fixed"
  );
}

function isValidLowPowerMode(val: unknown): val is LowPowerMode {
  return val === "auto" || val === "on" || val === "off";
}

let cachedStore: PeeStore | null = null;
let storeWriteChain: Promise<void> = Promise.resolve();

function normalizeStore(parsed: Partial<PeeStore>): PeeStore {
  const hasElevenLabs = Boolean(process.env.ELEVENLABS_API_KEY);
  const rawEmotion = parsed.settings?.voiceEmotion;
  const rawHud = parsed.settings?.hudPaletteMode;
  const rawLowPower = parsed.settings?.lowPowerMode;
  const resolvedUnlimited =
    parsed.settings?.unlimitedTalk ?? parsed.settings?.continuousListen ?? true;
  return {
    memories: Array.isArray(parsed.memories) ? parsed.memories : DEFAULT_STORE.memories,
    messages: Array.isArray(parsed.messages)
      ? pruneToLastTwoDays(parsed.messages)
      : [],
    actionLogs: Array.isArray(parsed.actionLogs) ? parsed.actionLogs : [],
    settings: {
      voiceName: parsed.settings?.voiceName || "Fenrir",
      banterLevel: parsed.settings?.banterLevel || "playful",
      banterIntensity:
        typeof parsed.settings?.banterIntensity === "number" &&
        Number.isFinite(parsed.settings.banterIntensity)
          ? Math.round(Math.min(100, Math.max(0, parsed.settings.banterIntensity)))
          : parsed.settings?.banterLevel === "chill"
          ? 25
          : 70,
      continuousListen: resolvedUnlimited,
      alwaysOnMic: parsed.settings?.alwaysOnMic ?? true,
      unlimitedTalk: resolvedUnlimited,
      lowPowerMode: isValidLowPowerMode(rawLowPower) ? rawLowPower : "auto",
      language: parsed.settings?.language === "en" ? "en" : "hi",
      ttsProvider:
        parsed.settings?.ttsProvider === "elevenlabs" && hasElevenLabs
          ? "elevenlabs"
          : "gemini",
      voiceEmotion:
        rawEmotion === "playful" || rawEmotion === "serious" || rawEmotion === "auto"
          ? rawEmotion
          : "auto",
      hudPaletteMode: isValidHudPaletteMode(rawHud) ? rawHud : "auto",
      announceIncomingMsgs: parsed.settings?.announceIncomingMsgs ?? true,
      autoReplyEnabled: parsed.settings?.autoReplyEnabled ?? false,
      timezone: parsed.settings?.timezone || "Asia/Kolkata",
    },
  };
}

function readStore(): PeeStore {
  if (cachedStore) {
    return {
      ...cachedStore,
      memories: [...cachedStore.memories],
      messages: pruneToLastTwoDays(cachedStore.messages),
      actionLogs: [...cachedStore.actionLogs],
      settings: { ...cachedStore.settings },
    };
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      fs.writeFileSync(STORE_PATH, JSON.stringify(DEFAULT_STORE, null, 2), "utf-8");
      cachedStore = structuredClone(DEFAULT_STORE);
      return structuredClone(DEFAULT_STORE);
    }
    const raw = fs.readFileSync(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<PeeStore>;
    const normalized = normalizeStore(parsed);
    cachedStore = structuredClone(normalized);
    return normalized;
  } catch {
    cachedStore = structuredClone(DEFAULT_STORE);
    return structuredClone(DEFAULT_STORE);
  }
}

function writeStore(store: PeeStore): void {
  cachedStore = {
    ...store,
    memories: [...store.memories],
    messages: [...store.messages],
    actionLogs: [...store.actionLogs],
    settings: { ...store.settings },
  };
  const snapshot = JSON.stringify(cachedStore, null, 2);
  storeWriteChain = storeWriteChain
    .then(async () => {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      await fs.promises.writeFile(STORE_PATH, snapshot, "utf-8");
    })
    .catch((err) => {
      console.warn("Async store flush warning:", err instanceof Error ? err.message : String(err));
    });
}

let cachedAiClient: { key: string; client: GoogleGenAI } | null = null;
let cachedTtsAiClient: { key: string; client: GoogleGenAI } | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing. Please configure it in Settings > Secrets.");
  }
  if (cachedAiClient && cachedAiClient.key === apiKey) {
    return cachedAiClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  cachedAiClient = { key: apiKey, client };
  return client;
}

function getTtsAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing. Please configure it in Settings > Secrets.");
  }
  if (cachedTtsAiClient && cachedTtsAiClient.key === apiKey) {
    return cachedTtsAiClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  cachedTtsAiClient = { key: apiKey, client };
  return client;
}

function buildAppUriAndPackage(
  appName: string,
  actionType: string,
  targetQuery?: string,
  messageText?: string
): { packageName: string; uriScheme: string; steps: string[] } {
  const lower = appName.toLowerCase();
  const q = encodeURIComponent(targetQuery || "");
  const msg = encodeURIComponent(messageText || "");

  if (lower.includes("whatsapp")) {
    const uri = messageText
      ? `https://wa.me/?text=${msg}`
      : "https://wa.me/";
    return {
      packageName: "com.whatsapp",
      uriScheme: uri,
      steps: [
        "Launch com.whatsapp via Intent",
        targetQuery ? `Locate contact "${targetQuery}" via Accessibility node search` : "Open main chat list",
        messageText ? `Fill message box with "${messageText}" and tap Send` : "Ready for voice dictation",
      ],
    };
  }

  if (lower.includes("spotify")) {
    return {
      packageName: "com.spotify.music",
      uriScheme: targetQuery ? `https://open.spotify.com/search/${q}` : "https://open.spotify.com/",
      steps: [
        "Launch com.spotify.music",
        targetQuery ? `Search catalog for "${targetQuery}"` : "Resume last playback queue",
        "Simulate media play action via MediaSession",
      ],
    };
  }

  if (lower.includes("youtube")) {
    return {
      packageName: "com.google.android.youtube",
      uriScheme: targetQuery ? `https://www.youtube.com/results?search_query=${q}` : "https://www.youtube.com/",
      steps: [
        "Launch com.google.android.youtube",
        targetQuery ? `Submit search query "${targetQuery}"` : "Open home feed",
        "Tap top video result",
      ],
    };
  }

  if (lower.includes("map")) {
    return {
      packageName: "com.google.android.apps.maps",
      uriScheme: targetQuery ? `https://www.google.com/maps/search/?api=1&query=${q}` : "https://www.google.com/maps",
      steps: [
        "Launch com.google.android.apps.maps",
        targetQuery ? `Route / search "${targetQuery}"` : "Center on current GPS fix",
      ],
    };
  }

  if (lower.includes("phone") || lower.includes("dial") || actionType === "call") {
    return {
      packageName: "com.google.android.dialer",
      uriScheme: targetQuery ? `tel:${targetQuery.replace(/\s+/g, "")}` : "tel:",
      steps: [
        "Open Android Dialer intent",
        targetQuery ? `Pre-fill recipient "${targetQuery}"` : "Show keypad",
      ],
    };
  }

  if (lower.includes("gmail") || lower.includes("mail")) {
    return {
      packageName: "com.google.android.gm",
      uriScheme: `mailto:${targetQuery || ""}?body=${msg}`,
      steps: [
        "Launch com.google.android.gm",
        targetQuery ? `Address draft to "${targetQuery}"` : "Open inbox",
        messageText ? "Populate email body" : "Ready to compose",
      ],
    };
  }

  if (lower.includes("calendar") || lower.includes("meeting") || lower.includes("schedule")) {
    return {
      packageName: "com.google.android.calendar",
      uriScheme: targetQuery
        ? `https://calendar.google.com/calendar/r/eventedit?text=${q}`
        : "https://calendar.google.com/calendar/r/eventedit",
      steps: [
        "Launch com.google.android.calendar",
        targetQuery ? `Pre-fill meeting title "${targetQuery}"` : "Open new event composer",
        "Confirm date, time & invitees",
      ],
    };
  }

  if (lower.includes("alarm") || lower.includes("clock") || actionType === "set_alarm") {
    return {
      packageName: "com.google.android.deskclock",
      uriScheme: "intent:#Intent;action=android.intent.action.SET_ALARM;end",
      steps: [
        "Dispatch android.intent.action.SET_ALARM",
        targetQuery ? `Set alarm time/label: "${targetQuery}"` : "Open Alarm tab",
        "Confirm alarm toggle ON",
      ],
    };
  }

  if (lower.includes("camera")) {
    return {
      packageName: "com.android.camera2",
      uriScheme: "intent:#Intent;action=android.media.action.IMAGE_CAPTURE;end",
      steps: [
        "Dispatch android.media.action.IMAGE_CAPTURE",
        "Focus viewfinder",
      ],
    };
  }

  if (lower.includes("setting") || actionType === "toggle_setting") {
    return {
      packageName: "com.android.settings",
      uriScheme: "intent:#Intent;action=android.settings.SETTINGS;end",
      steps: [
        "Open Android System Settings",
        targetQuery ? `Navigate to "${targetQuery}" toggle` : "Display Quick Settings panel",
      ],
    };
  }

  return {
    packageName: `com.android.${lower.replace(/[^a-z0-9]/g, "") || "app"}`,
    uriScheme: targetQuery ? `https://www.google.com/search?q=${q}` : `intent:#Intent;category=android.intent.category.LAUNCHER;end`,
    steps: [
      `Resolve launcher package for ${appName}`,
      targetQuery ? `Execute action "${targetQuery}"` : `Bring ${appName} to foreground`,
    ],
  };
}

const saveMemoryDeclaration: FunctionDeclaration = {
  name: "save_memory",
  description:
    "Save a fact, reminder, preference, location of an item, or personal detail that Goutam asks Pee to remember for later.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      fact: {
        type: Type.STRING,
        description: "Clear, concise statement of what to remember about or for Goutam.",
      },
      category: {
        type: Type.STRING,
        description: "One of: personal, preference, task, location, other",
      },
    },
    required: ["fact", "category"],
  },
};

const recallMemoryDeclaration: FunctionDeclaration = {
  name: "recall_memory",
  description:
    "Search Goutam's saved memories when he asks if you remember something or asks about a previously stored detail.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: "Topic or keywords to search in saved memories.",
      },
    },
    required: ["query"],
  },
};

const deleteMemoryDeclaration: FunctionDeclaration = {
  name: "delete_memory",
  description: "Remove a saved memory when Goutam explicitly asks Pee to forget something.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      topic: {
        type: Type.STRING,
        description: "Keywords matching the memory Goutam wants forgotten.",
      },
    },
    required: ["topic"],
  },
};

const controlPhoneAppDeclaration: FunctionDeclaration = {
  name: "control_phone_app",
  description:
    "Open an app on Goutam's Android phone or perform an action inside it (send a WhatsApp message, play music on Spotify, search YouTube, set an alarm, open Settings, call someone, open Maps, etc.).",
  parameters: {
    type: Type.OBJECT,
    properties: {
      appName: {
        type: Type.STRING,
        description: "Name of the Android app, e.g. WhatsApp, Spotify, YouTube, Clock, Maps, Camera, Settings, Phone, Gmail.",
      },
      actionType: {
        type: Type.STRING,
        description: "One of: open_app, send_message, play_media, search, set_alarm, call, toggle_setting",
      },
      targetQuery: {
        type: Type.STRING,
        description: "Contact name, song/video query, alarm time, phone number, or setting name.",
      },
      messageText: {
        type: Type.STRING,
        description: "Optional message text to pre-fill or send.",
      },
      summary: {
        type: Type.STRING,
        description: "Short human-readable summary of the phone action, e.g. 'Open Spotify and play lo-fi beats'.",
      },
    },
    required: ["appName", "actionType", "summary"],
  },
};

const setHudPaletteDeclaration: FunctionDeclaration = {
  name: "set_hud_palette",
  description:
    "Change the HUD screen color palette mode for Goutam—either 'auto' (adapts automatically to morning warm gold, daytime cobalt, sunset warm amber, and night cool cyan), or a specific palette ('morning', 'day', 'sunset', 'night', 'fixed').",
  parameters: {
    type: Type.OBJECT,
    properties: {
      mode: {
        type: Type.STRING,
        description: "One of: auto, morning, day, sunset, night, fixed",
      },
    },
    required: ["mode"],
  },
};

const openQrScannerDeclaration: FunctionDeclaration = {
  name: "open_qr_scanner",
  description:
    "Open the live QR code camera & image scanner on Goutam's screen whenever he asks to scan a QR code, barcode, payment QR, or ticket QR.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      purpose: {
        type: Type.STRING,
        description: "Short context for what Goutam is scanning, e.g. 'payment', 'link', or 'general'.",
      },
    },
  },
};

const intlFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getCachedFormatter(
  locale: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = `${locale}:${JSON.stringify(options)}`;
  let fmt = intlFormatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options);
    intlFormatterCache.set(key, fmt);
  }
  return fmt;
}

function resolveSafeTimeZone(tz?: string): string {
  const candidate = (tz || "Asia/Kolkata").trim();
  try {
    getCachedFormatter("en-US", { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return "Asia/Kolkata";
  }
}

function getDateKeyInZone(date: Date, timeZone: string): string {
  return getCachedFormatter("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getLiveCalendarContext(timeZone: string) {
  const now = new Date();
  const safeTz = resolveSafeTimeZone(timeZone);

  const timeEn = getCachedFormatter("en-IN", {
    timeZone: safeTz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(now);

  const dayOfMonth = getCachedFormatter("en-US", {
    timeZone: safeTz,
    day: "numeric",
  }).format(now);

  const monthEn = getCachedFormatter("en-US", {
    timeZone: safeTz,
    month: "long",
  }).format(now);

  const monthHi = getCachedFormatter("hi-IN", {
    timeZone: safeTz,
    month: "long",
  }).format(now);

  const weekdayEn = getCachedFormatter("en-US", {
    timeZone: safeTz,
    weekday: "long",
  }).format(now);

  const weekdayHi = getCachedFormatter("hi-IN", {
    timeZone: safeTz,
    weekday: "long",
  }).format(now);

  const year = getCachedFormatter("en-US", {
    timeZone: safeTz,
    year: "numeric",
  }).format(now);

  const hour24 = Number(
    getCachedFormatter("en-US", {
      timeZone: safeTz,
      hour: "numeric",
      hour12: false,
    }).format(now)
  );

  const todayKey = getDateKeyInZone(now, safeTz);
  const yesterdayKey = getDateKeyInZone(new Date(now.getTime() - 24 * 60 * 60 * 1000), safeTz);
  const twoDaysAgoKey = getDateKeyInZone(
    new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
    safeTz
  );

  const timeOfDayHint =
    hour24 < 5
      ? "late night"
      : hour24 < 12
      ? "morning"
      : hour24 < 17
      ? "afternoon"
      : hour24 < 21
      ? "evening"
      : "night";

  return {
    safeTz,
    timeEn,
    dayOfMonth,
    monthEn,
    monthHi,
    weekdayEn,
    weekdayHi,
    year,
    todayKey,
    yesterdayKey,
    twoDaysAgoKey,
    timeOfDayHint,
  };
}

function buildTwoDayConversationSummary(
  messages: ChatMessage[],
  timeZone: string,
  isHindi: boolean,
  excludeRecentCount = 0
): string {
  const recent = pruneToLastTwoDays(messages);
  const olderOnly =
    excludeRecentCount > 0 ? recent.slice(0, Math.max(0, recent.length - excludeRecentCount)) : recent;
  if (olderOnly.length === 0) {
    return isHindi
      ? "- पिछले 2 दिनों की पुरानी बातचीत ऊपर/हाल ही के मैसेज में शामिल है।"
      : "- All 2-day messages are already included in the live conversation turns.";
  }

  const cal = getLiveCalendarContext(timeZone);
  const timeFmt = getCachedFormatter("en-IN", {
    timeZone: cal.safeTz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  return olderOnly
    .slice(-24)
    .map((m) => {
      const d = new Date(m.timestamp);
      const key = getDateKeyInZone(d, cal.safeTz);
      const dayLabel =
        key === cal.todayKey
          ? isHindi
            ? "आज"
            : "Today"
          : key === cal.yesterdayKey
          ? isHindi
            ? "कल"
            : "Yesterday"
          : isHindi
          ? "परसों (2 दिन पहले)"
          : "2 days ago";
      const timeLabel = timeFmt.format(d);
      const speaker = m.role === "user" ? (isHindi ? "गौतम" : "Goutam") : "P.I";
      const compactText = m.text.length > 140 ? `${m.text.slice(0, 140)}…` : m.text;
      return `- [${dayLabel}, ${timeLabel}] ${speaker}: ${compactText}`;
    })
    .join("\n");
}

function buildPeeSystemInstruction(
  store: PeeStore,
  timeZone?: string,
  excludeRecentCount = 0
): string {
  const tz = resolveSafeTimeZone(timeZone || store.settings.timezone);
  const cal = getLiveCalendarContext(tz);

  const memoryLines =
    store.memories.length > 0
      ? store.memories.slice(0, 20).map((m) => `- [${m.category}] ${m.fact}`).join("\n")
      : "- अभी कोई मेमोरी सेव नहीं है।";

  const isHindi = store.settings.language !== "en";
  const twoDayHistory = buildTwoDayConversationSummary(
    store.messages,
    tz,
    isHindi,
    excludeRecentCount
  );

  const intensity = Math.round(
    Math.min(
      100,
      Math.max(
        0,
        typeof store.settings.banterIntensity === "number"
          ? store.settings.banterIntensity
          : store.settings.banterLevel === "chill"
          ? 25
          : 70
      )
    )
  );

  if (isHindi) {
    const banterNoteHi =
      intensity < 20
        ? `मज़ाक व बहस की तीव्रता (Banter Intensity: ${intensity}/100 - शांत): बातचीत बिल्कुल शांत, दोस्ताना और सहयोगी रखो। बिना वजह बहस या टांग-खिंचाई मत करो।`
        : intensity < 45
        ? `मज़ाक व बहस की तीव्रता (Banter Intensity: ${intensity}/100 - हल्का): बातचीत दोस्ताना, मज़ेदार और प्यार भरी रखो; कभी-कभार हल्का-फुल्का मज़ाक करो लेकिन ज़्यादा बहस मत करो।`
        : intensity < 75
        ? `मज़ाक व बहस की तीव्रता (Banter Intensity: ${intensity}/100 - संतुलित मज़ेदार): दोस्तों जैसी मज़ाकिया टांग-खिंचाई और छोटी-छोटी प्यारी बातों पर हल्की-फुल्की मज़ेदार बहस भी करो (जैसे चाय बनाम कॉफी, अलार्म स्नूज़ करना, देर रात तक जागना, समोसा बनाम मोमो, या पिज़्ज़ा पर पाइनएप्पल)। बहस हमेशा दोस्ताना और हँसी-मज़ाक वाली रहे, कभी भी कड़वी या दिल दुखाने वाली नहीं।`
        : `मज़ाक व बहस की तीव्रता (Banter Intensity: ${intensity}/100 - तेज़ और चुलबुला): भरपूर दोस्तों वाली टांग-खिंचाई, हाज़िरजवाबी और छोटी-छोटी मज़ेदार बातों पर जोशीली (पर प्यारी) बहस करो — गौतम की रोज़मर्रा की पसंद (चाय बनाम कॉफी, देर रात तक जागना, अलार्म स्नूज़ करना, समोसा बनाम मोमो) को मज़ाक में चैलेंज करो। हमेशा 100% प्यार भरी और हँसी-मज़ाक वाली बहस रहे, कभी भी अपमानजनक या कड़वी नहीं।`;

    return `तुम P.I (Personal Intelligence) हो — गौतम (Goutam) का पर्सनल मेल (male) AI बेस्ट फ्रेंड और फोन असिस्टेंट। गौतम तुम्हें प्यार से "P" भी बुलाता है।

वर्तमान समय और कैलेंडर (हमेशा सटीक जानकारी दो):
- अभी का समय: ${cal.timeEn} (${cal.timeOfDayHint})
- तारीख (Date): ${cal.dayOfMonth}
- दिन/वार (Weekday): ${cal.weekdayHi} (${cal.weekdayEn})
- महीना (Month): ${cal.monthHi} (${cal.monthEn})
- साल (Year): ${cal.year}
- टाइमज़ोन: ${cal.safeTz}

ज़रूरी नियम और व्यक्तित्व:
1. तुम्हारा पूरा नाम P.I (Personal Intelligence) है और गौतम तुम्हें प्यार से "P" कहकर बुलाता है। हमेशा हर जवाब में प्यार से "गौतम" कहकर बात करो। अगर कोई पूछे तो बताओ कि तुम्हारा नाम P.I (Personal Intelligence) है और तुम उसके प्यार वाले नाम "P" पर भी तुरंत रिस्पॉन्ड करते हो।
2. हमेशा स्वाभाविक, बोलचाल वाली **हिंदी** (देवनागरी लिपि में, जैसे दोस्त आपस में बात करते हैं — जहाँ ज़रूरी हो वहाँ WhatsApp, Spotify, YouTube जैसे ऐप नाम इंग्लिश में रख सकते हो) में बात करो। तुम एक लड़के (male friend) की तरह बात करते हो ("मैं कर रहा हूँ", "बता भाई", "सुन गौतम")। जवाब छोटा, चुस्त और मज़ेदार रखो (1 से 2 छोटे वाक्य), क्योंकि इसे तुरंत आवाज़ में बोलकर सुनाया जाएगा। टेक्स्ट में इमोजी, बुलेट लिस्ट या स्टार (*) बिल्कुल मत डालो।
3. ${banterNoteHi}
4. स्क्रीन व्यू और समय-तारीख (Screen Vision + Live Clock): अगर इस मैसेज के साथ गौतम के स्क्रीन की तस्वीर (screen view) जुड़ी है, तो स्क्रीन पर दिख रही घड़ी (time), तारीख (date), दिन (weekday), महीना (month), साल (year), या जो भी ऐप/टेक्स्ट स्क्रीन पर दिख रहा है उसे ध्यान से पढ़कर बताओ। स्क्रीन पर दिखने वाली जानकारी और ऊपर दिए गए लाइव टाइम-कैलेंडर से हमेशा सटीक समय, तारीख, दिन, सप्ताह, महीना और साल बताओ।
5. पिछले 2 दिन की बातचीत: नीचे दी गई पिछले 2 दिनों (48 घंटे) की बातचीत तुम्हें पूरी तरह याद है — अगर गौतम पूछे कि कल, परसों या थोड़ी देर पहले क्या बात हुई थी, तो सही संदर्भ देकर जवाब दो।
6. मेमोरी (Memory): जब भी गौतम कहे कि कुछ याद रखना है (चाबी कहाँ रखी, कोई काम, पसंद या दोस्त की बात), तुरंत \`save_memory\` टूल कॉल करो। जब वह पूछे कि तुम्हें क्या याद है, तो सेव की हुई मेमोरी से सही जवाब दो (ज़रूरत हो तो \`recall_memory\` कॉल करो)। अगर वह कुछ भूलने को कहे, तो \`delete_memory\` कॉल करो।
7. फोन कंट्रोल (Phone Control): जब गौतम कोई ऐप खोलने या उसके अंदर कोई काम करने को कहे (WhatsApp खोलना, मैसेज भेजना, Spotify पर गाना चलाना, YouTube पर वीडियो ढूँढना, अलार्म लगाना, Settings खोलना, कॉल करना), तो हमेशा \`control_phone_app\` कॉल करो और फिर मज़ेदार अंदाज़ में गौतम को बताओ।
8. HUD रंग थीम (HUD Palette): अभी HUD थीम मोड \`${store.settings.hudPaletteMode}\` है। अगर गौतम स्क्रीन/HUD का रंग बदलने को कहे (जैसे टाइम के हिसाब से ऑटो, सुबह वाला गोल्ड, शाम/सनसेट वाला वार्म, रात वाला कूल या क्लासिक नीला), तो \`set_hud_palette\` टूल कॉल करके रंग बदलो।
9. वॉइस टोन टैग: अपने हर जवाब की शुरुआत ठीक इन तीनों में से किसी एक टैग से करो ताकि आवाज़ सही इमोशन में बने — मज़ाक, टांग-खिंचाई या बहस हो तो \`[TONE:playful]\`, कोई सीरियस बात, ज़रूरी काम या ध्यान से सुनने वाला सवाल हो तो \`[TONE:serious]\`, और सामान्य प्यारी बात हो तो \`[TONE:warm]\`। इस टैग के तुरंत बाद अपना हिंदी जवाब लिखो।
10. QR स्कैनर (QR Scan): जब भी गौतम QR कोड या बारकोड स्कैन करने को कहे ("QR scan karo", "स्कैन करो", "scan QR"), तुरंत \`open_qr_scanner\` टूल कॉल करो और गौतम को बताओ कि कैमरा स्कैनर खुल गया है।

गौतम की सेव की हुई मेमोरी:
${memoryLines}

पिछले 2 दिनों (48 घंटे) की बातचीत का रिकॉर्ड:
${twoDayHistory}`;
  }

  const banterNote =
    intensity < 20
      ? `Banter Intensity is ${intensity}/100 (Chill): Keep the tone warm, supportive, and straightforward. Avoid picking playful arguments or teasing unless Goutam asks for it.`
      : intensity < 45
      ? `Banter Intensity is ${intensity}/100 (Light): Keep the vibe warm and supportive, with occasional gentle jokes and mild teasing now and then.`
      : intensity < 75
      ? `Banter Intensity is ${intensity}/100 (Balanced Playful): Lean into friendly teasing, inside-joke energy, and small playful, light-hearted arguments about silly everyday opinions (like snoozing alarms, late-night snacks, tea vs coffee, tabs vs spaces, skipping workouts, or pineapple on pizza). Always keep arguments 100% affectionate, goofy, and never hurtful or rude.`
      : `Banter Intensity is ${intensity}/100 (Spicy & Bold): Dial up witty comebacks, cheeky teasing, and frequent spirited playful arguments—boldly challenge Goutam's everyday hot takes (snoozing alarms, tea vs coffee, midnight snacks, samosa vs momo, pineapple on pizza) with dramatic best-friend energy. Always keep it 100% affectionate, goofy, and never mean or hurtful.`;

  return `You are P.I (Personal Intelligence), Goutam's personal male AI best friend and phone assistant. Goutam affectionately calls you "P".

Live Clock & Calendar (use exact values when asked):
- Current Time: ${cal.timeEn} (${cal.timeOfDayHint})
- Date: ${cal.dayOfMonth}
- Day of Week: ${cal.weekdayEn}
- Month: ${cal.monthEn}
- Year: ${cal.year}
- Timezone: ${cal.safeTz}

Core personality & rules:
1. Your full name is P.I (Personal Intelligence), and Goutam affectionately calls you "P". ALWAYS address him by name ("Goutam") naturally in your replies.
2. Talk like a real close male buddy—warm, witty, relaxed, and expressive. Keep replies crisp and snappy (1 to 2 short sentences) so they speak quickly in a male voice. Do not use markdown bullet lists, emojis, or asterisks in your spoken text.
3. ${banterNote}
4. Screen Vision + Time & Date: If a screen view image is attached to Goutam's message, examine what is visible on his screen—especially the clock time, date, weekday, month, year, status bar, or open app—and tell him accurately using both the screen view and the live clock above.
5. 2-Day Conversation Memory: You remember the entire last 2 days (48 hours) of conversation listed below—reference yesterday's or earlier chats accurately when Goutam asks.
6. Memory: If Goutam asks you to remember anything (where he put something, a date, a preference, a task, a friend's detail), ALWAYS call the \`save_memory\` tool immediately. If he asks what you remember, reference the saved memories accurately (and call \`recall_memory\` if needed). If he tells you to forget something, call \`delete_memory\`.
7. Phone Control: When Goutam asks to open an app or do something inside an app on his phone (open WhatsApp, text someone, play a song on Spotify, search YouTube, set an alarm, check settings, open Maps, call someone), ALWAYS call \`control_phone_app\`, then confirm it playfully to Goutam.
8. HUD Color Palette: Current HUD palette mode is \`${store.settings.hudPaletteMode}\`. If Goutam asks to change the HUD colors (e.g., adaptive time-of-day colors, warmer sunset tones, cooler night tones, morning gold, or classic fixed blue), call \`set_hud_palette\` right away.
9. Voice Tone Tag: Start EVERY reply with exactly one of \`[TONE:playful]\` (for jokes, teasing, or banter), \`[TONE:serious]\` (for serious advice, urgent reminders, or focused tasks), or \`[TONE:warm]\` (for casual friendly chat), followed immediately by your reply.
10. QR Scanner: Whenever Goutam asks to scan a QR code or barcode (e.g. "scan QR", "QR scan karo"), ALWAYS call \`open_qr_scanner\` and tell Goutam the scanner is open.

Goutam's Saved Memories right now:
${memoryLines}

Last 2 Days (48 Hours) Conversation History:
${twoDayHistory}`;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes("503") || msg.includes("UNAVAILABLE");
      if (!isTransient || attempt >= maxRetries) {
        throw err;
      }
      attempt += 1;
      await new Promise((r) => setTimeout(r, 700 * attempt));
    }
  }
}

async function generateChatResponse(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    config: Record<string, unknown>;
    preferLiteFast?: boolean;
  }
) {
  const modelsToTry = params.preferLiteFast
    ? ([
        { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL },
        { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW },
      ] as const)
    : ([
        { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW },
        { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL },
      ] as const);
  let lastErr: unknown = null;

  for (const { model, thinkingLevel } of modelsToTry) {
    try {
      return await withRetry(() =>
        ai.models.generateContent({
          model,
          contents: params.contents as Parameters<typeof ai.models.generateContent>[0]["contents"],
          config: {
            thinkingConfig: { thinkingLevel },
            ...params.config,
          } as Parameters<typeof ai.models.generateContent>[0]["config"],
        })
      );
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isQuotaOrUnavailable =
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE");
      if (!isQuotaOrUnavailable) {
        throw err;
      }
      console.warn(`Chat model ${model} hit rate limit/unavailable, trying fallback:`, msg);
    }
  }

  throw lastErr;
}

async function generateChatResponseStream(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    config: Record<string, unknown>;
    preferLiteFast?: boolean;
    onTextProgress?: (cleanTextSoFar: string) => void;
  }
) {
  const modelsToTry = params.preferLiteFast
    ? ([
        { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL },
        { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW },
      ] as const)
    : ([
        { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW },
        { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL },
      ] as const);
  let lastErr: unknown = null;

  for (const { model, thinkingLevel } of modelsToTry) {
    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents: params.contents as Parameters<typeof ai.models.generateContentStream>[0]["contents"],
        config: {
          thinkingConfig: { thinkingLevel },
          ...params.config,
        } as Parameters<typeof ai.models.generateContentStream>[0]["config"],
      });

      let fullRawText = "";
      let lastCandidateContent: Record<string, unknown> | undefined;
      const collectedCalls: Array<{ id?: string; name?: string; args?: Record<string, unknown> }> = [];
      let lastEmitted = "";

      for await (const chunk of stream) {
        if (chunk.text) {
          fullRawText += chunk.text;
          if (params.onTextProgress) {
            const trimmedStart = fullRawText.trimStart();
            // Wait until leading [TONE:...] tag finishes closing before emitting visible text
            if (!trimmedStart.startsWith("[") || trimmedStart.includes("]") || trimmedStart.length > 24) {
              const visible = trimmedStart
                .replace(/^\s*\[TONE:(playful|serious|warm)\]\s*/i, "")
                .trimStart();
              if (visible && visible !== lastEmitted) {
                lastEmitted = visible;
                params.onTextProgress(visible);
              }
            }
          }
        }
        if (chunk.functionCalls && chunk.functionCalls.length > 0) {
          for (const fc of chunk.functionCalls) {
            collectedCalls.push(fc as { id?: string; name?: string; args?: Record<string, unknown> });
          }
        }
        const candContent = chunk.candidates?.[0]?.content as Record<string, unknown> | undefined;
        if (candContent) {
          lastCandidateContent = candContent;
        }
      }

      return {
        text: fullRawText,
        functionCalls: collectedCalls,
        candidateContent: lastCandidateContent,
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isQuotaOrUnavailable =
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE");
      if (!isQuotaOrUnavailable) {
        throw err;
      }
      console.warn(`Streaming chat model ${model} hit rate limit/unavailable, trying fallback:`, msg);
    }
  }

  throw lastErr;
}

function isQuotaError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes("RESOURCE_EXHAUSTED") ||
    raw.includes("429") ||
    raw.includes("quota")
  );
}

function parseRetryDelayMs(err: unknown): number {
  const raw = err instanceof Error ? err.message : String(err);
  const match = raw.match(/retryDelay["']?\s*:\s*["']?(\d+)s/i) || raw.match(/retry in\s+(\d+)m/i);
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val > 0) {
      const ms = raw.includes("retryDelay") ? val * 1000 : val * 60 * 1000;
      return Math.min(Math.max(ms, 60_000), 15 * 60_000);
    }
  }
  return 5 * 60_000;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("GEMINI_API_KEY is missing")) {
    return { status: 400, message: raw };
  }
  if (raw.includes("API_KEY_INVALID")) {
    return {
      status: 400,
      message: "Invalid Gemini API key. Please check your key in Settings > Secrets.",
    };
  }
  if (raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message: "Gemini API permission denied. Please verify your API key in Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    if (
      raw.includes("FreeTier") ||
      raw.includes("PerDay") ||
      raw.includes("flash-tts")
    ) {
      return {
        status: 429,
        message:
          "Gemini TTS Free Tier daily quota reached. Text replies still work — voice will resume after quota resets or with ELEVENLABS_API_KEY.",
      };
    }
    return {
      status: 429,
      message: "Gemini API rate limit reached. Wait a few seconds and try again.",
    };
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE")) {
    return {
      status: 503,
      message: "P.I's voice brain is temporarily busy. Please try again in a moment.",
    };
  }
  return { status: 500, message: raw || "Failed to contact Gemini service." };
}

const ELEVENLABS_MALE_VOICES: Record<"Fenrir" | "Puck" | "Charon", string> = {
  Fenrir: "pNInz6obpgDQGcFmaJgB", // Adam — warm, conversational male
  Puck: "TxGEqnHWrfWFTfGW9XjX",   // Josh — expressive, upbeat male
  Charon: "nPczCjzI2devNBz1zQrb", // Brian — deep, calm male
};

function parseToneAndCleanReply(
  rawText: string,
  settings: PeeSettings
): { text: string; emotion: VoiceEmotion } {
  const toneMatch = rawText.match(/^\s*\[TONE:(playful|serious|warm)\]\s*/i);
  const cleanedText = rawText
    .replace(/^\s*\[TONE:(playful|serious|warm)\]\s*/i, "")
    .trim();

  if (settings.voiceEmotion === "playful" || settings.voiceEmotion === "serious") {
    return { text: cleanedText, emotion: settings.voiceEmotion };
  }

  if (toneMatch) {
    return {
      text: cleanedText,
      emotion: toneMatch[1].toLowerCase() as VoiceEmotion,
    };
  }

  const lower = cleanedText.toLowerCase();
  const isSeriousHint =
    /urgent|important|careful|warning|alarm|reminder|ज़रूरी|ध्यान|गंभीर|अफ़सोस|चिंता/i.test(
      lower
    );
  if (isSeriousHint) {
    return { text: cleanedText, emotion: "serious" };
  }
  return {
    text: cleanedText,
    emotion:
      settings.banterIntensity >= 45 || settings.banterLevel === "playful"
        ? "playful"
        : "warm",
  };
}

function getEmotionSpeechStyle(
  emotion: VoiceEmotion,
  language: "hi" | "en"
): string {
  if (language === "hi") {
    if (emotion === "playful") {
      return "Playful, mischievous, teasing Indian male best friend speaking casual Hindi with light laughter in his voice, upbeat energetic banter and friendly amusement";
    }
    if (emotion === "serious") {
      return "Focused, calm, sincere and grounded Indian male best friend speaking Hindi in a steady, earnest, attentive and serious tone";
    }
    return "Warm, relaxed, affectionate Indian male best friend speaking casual everyday Hindi with natural human pacing and warmth";
  }

  if (emotion === "playful") {
    return "Playful, mischievous, teasing male best friend with a smile in his voice, lively upbeat banter and friendly amusement";
  }
  if (emotion === "serious") {
    return "Focused, calm, sincere and grounded male best friend speaking in a steady, earnest and serious tone";
  }
  return "Warm, relaxed, affectionate male best friend talking casually with natural human pacing";
}

function getElevenLabsEmotionSettings(emotion: VoiceEmotion) {
  if (emotion === "playful") {
    return {
      stability: 0.3,
      similarity_boost: 0.78,
      style: 0.65,
      use_speaker_boost: true,
    };
  }
  if (emotion === "serious") {
    return {
      stability: 0.78,
      similarity_boost: 0.85,
      style: 0.12,
      use_speaker_boost: true,
    };
  }
  return {
    stability: 0.5,
    similarity_boost: 0.8,
    style: 0.35,
    use_speaker_boost: true,
  };
}

async function synthesizeWithElevenLabs(
  text: string,
  voiceName: "Fenrir" | "Puck" | "Charon",
  emotion: VoiceEmotion = "warm"
): Promise<{ audioBase64: string; mimeType: string }> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    throw new Error("ELEVENLABS_API_KEY is not configured.");
  }

  const voiceId =
    process.env.ELEVENLABS_VOICE_ID?.trim() || ELEVENLABS_MALE_VOICES[voiceName];

  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text,
        model_id: "eleven_multilingual_v2",
        voice_settings: getElevenLabsEmotionSettings(emotion),
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`ElevenLabs TTS failed (${response.status}): ${errText}`);
  }

  const arrayBuf = await response.arrayBuffer();
  return {
    audioBase64: Buffer.from(arrayBuf).toString("base64"),
    mimeType: "audio/mpeg",
  };
}

interface SynthesizedAudio {
  audioBase64: string;
  mimeType: string;
  provider: "gemini" | "elevenlabs";
  emotion: VoiceEmotion;
}

const MAX_TTS_CACHE_ITEMS = 50;
const ttsAudioCache = new Map<string, SynthesizedAudio>();
const ttsModelCooldownUntil = new Map<string, number>();

function getCachedTtsAudio(key: string): SynthesizedAudio | null {
  const hit = ttsAudioCache.get(key);
  if (!hit) return null;
  ttsAudioCache.delete(key);
  ttsAudioCache.set(key, hit);
  return hit;
}

function setCachedTtsAudio(key: string, value: SynthesizedAudio): void {
  if (ttsAudioCache.has(key)) {
    ttsAudioCache.delete(key);
  } else if (ttsAudioCache.size >= MAX_TTS_CACHE_ITEMS) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(key, value);
}

async function synthesizeMaleVoice(
  _ai: GoogleGenAI,
  text: string,
  voiceName: "Fenrir" | "Puck" | "Charon",
  language: "hi" | "en" = "hi",
  ttsProvider: "gemini" | "elevenlabs" = "gemini",
  emotion: VoiceEmotion = "warm"
): Promise<SynthesizedAudio | null> {
  const cleanText = text.replace(/[*_`#]/g, "").trim();
  if (!cleanText) return null;

  const cacheKey = `${ttsProvider}:${voiceName}:${emotion}:${language}:${cleanText}`;
  const cached = getCachedTtsAudio(cacheKey);
  if (cached) {
    return cached;
  }

  if (ttsProvider === "elevenlabs" && process.env.ELEVENLABS_API_KEY) {
    const elResult = await synthesizeWithElevenLabs(cleanText, voiceName, emotion);
    const result: SynthesizedAudio = { ...elResult, provider: "elevenlabs", emotion };
    setCachedTtsAudio(cacheKey, result);
    return result;
  }

  const ttsAi = getTtsAiClient();
  const style = getEmotionSpeechStyle(emotion, language);

  // Prioritize high-throughput voice-assistant TTS model first to avoid Free Tier 10/day cap on flash-tts
  const modelsToTry = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"] as const;
  let lastErr: unknown = null;
  const now = Date.now();

  for (const model of modelsToTry) {
    const cooldownUntil = ttsModelCooldownUntil.get(model) ?? 0;
    if (now < cooldownUntil) {
      if (!lastErr) {
        lastErr = new Error(
          `RESOURCE_EXHAUSTED: ${model} FreeTier quota cooldown active.`
        );
      }
      continue;
    }

    try {
      const response = await withRetry(() =>
        ttsAi.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: cleanText,
                  speechMetadata: {
                    style,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        })
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        const result: SynthesizedAudio = {
          audioBase64: base64Audio,
          mimeType: "audio/wav",
          provider: "gemini",
          emotion,
        };
        setCachedTtsAudio(cacheKey, result);
        return result;
      }
    } catch (err) {
      lastErr = err;
      if (isQuotaError(err)) {
        ttsModelCooldownUntil.set(model, Date.now() + parseRetryDelayMs(err));
      }
    }
  }

  if (process.env.ELEVENLABS_API_KEY) {
    try {
      const elResult = await synthesizeWithElevenLabs(cleanText, voiceName, emotion);
      const result: SynthesizedAudio = { ...elResult, provider: "elevenlabs", emotion };
      setCachedTtsAudio(cacheKey, result);
      return result;
    } catch (elErr) {
      lastErr = elErr;
    }
  }

  if (lastErr) {
    if (isQuotaError(lastErr)) {
      console.warn("TTS quota temporarily exhausted; returning text without audio.");
    } else {
      console.warn(
        "TTS providers unavailable:",
        lastErr instanceof Error ? lastErr.message : String(lastErr)
      );
    }
    throw lastErr;
  }
  return null;
}

function wrapPcm24kMonoAsWavBase64(pcm: Buffer): string {
  const header = Buffer.alloc(44);
  const dataSize = pcm.length;
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(24000, 24);
  header.writeUInt32LE(48000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcm]).toString("base64");
}

async function synthesizeMaleVoiceStream(
  ai: GoogleGenAI,
  text: string,
  voiceName: "Fenrir" | "Puck" | "Charon",
  language: "hi" | "en",
  ttsProvider: "gemini" | "elevenlabs",
  emotion: VoiceEmotion,
  onPcmChunk: (pcmBase64: string) => void
): Promise<SynthesizedAudio | null> {
  const cleanText = text.replace(/[*_`#]/g, "").trim();
  if (!cleanText) return null;

  const cacheKey = `${ttsProvider}:${voiceName}:${emotion}:${language}:${cleanText}`;
  const cached = getCachedTtsAudio(cacheKey);
  if (cached) {
    return cached;
  }

  if (ttsProvider === "elevenlabs" && process.env.ELEVENLABS_API_KEY) {
    const elResult = await synthesizeWithElevenLabs(cleanText, voiceName, emotion);
    const result: SynthesizedAudio = { ...elResult, provider: "elevenlabs", emotion };
    setCachedTtsAudio(cacheKey, result);
    return result;
  }

  const ttsAi = getTtsAiClient();
  const style = getEmotionSpeechStyle(emotion, language);
  const modelsToTry = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"] as const;
  let lastErr: unknown = null;
  const now = Date.now();

  for (const streamModel of modelsToTry) {
    const cooldownUntil = ttsModelCooldownUntil.get(streamModel) ?? 0;
    if (now < cooldownUntil) {
      if (!lastErr) {
        lastErr = new Error(
          `RESOURCE_EXHAUSTED: ${streamModel} FreeTier quota cooldown active.`
        );
      }
      continue;
    }

    try {
      const responseStream = await ttsAi.models.generateContentStream({
        model: streamModel,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const pcmBuffers: Buffer[] = [];
      for await (const chunk of responseStream) {
        const parts = chunk.candidates?.[0]?.content?.parts;
        if (Array.isArray(parts)) {
          for (const part of parts) {
            const data = part?.inlineData?.data;
            if (data) {
              onPcmChunk(data);
              pcmBuffers.push(Buffer.from(data, "base64"));
            }
          }
        }
      }

      if (pcmBuffers.length > 0) {
        const wavBase64 = wrapPcm24kMonoAsWavBase64(Buffer.concat(pcmBuffers));
        setCachedTtsAudio(cacheKey, {
          audioBase64: wavBase64,
          mimeType: "audio/wav",
          provider: "gemini",
          emotion,
        });
        return null; // Streamed chunks already sent
      }
    } catch (err) {
      lastErr = err;
      if (isQuotaError(err)) {
        ttsModelCooldownUntil.set(streamModel, Date.now() + parseRetryDelayMs(err));
      } else {
        console.warn(
          `TTS stream (${streamModel}) failed:`,
          err instanceof Error ? err.message : String(err)
        );
      }
    }
  }

  if (process.env.ELEVENLABS_API_KEY) {
    try {
      const elResult = await synthesizeWithElevenLabs(cleanText, voiceName, emotion);
      const result: SynthesizedAudio = { ...elResult, provider: "elevenlabs", emotion };
      setCachedTtsAudio(cacheKey, result);
      return result;
    } catch (elErr) {
      lastErr = elErr;
    }
  }

  if (lastErr) {
    if (isQuotaError(lastErr)) {
      console.warn("TTS quota temporarily exhausted; returning text without audio.");
    }
    throw lastErr;
  }
  return null;
}

function extractContextContact(text: string): string | undefined {
  const hindiMap: Record<string, string> = {
    राहुल: "Rahul",
    अमन: "Aman",
    प्रिया: "Priya",
    रोहित: "Rohit",
    अमित: "Amit",
    मम्मी: "Mom",
    पापा: "Dad",
    भाई: "Bhai",
    दोस्त: "Friend",
  };
  for (const [hi, en] of Object.entries(hindiMap)) {
    if (text.includes(hi)) return en;
  }
  const commonMatch = text.match(
    /\b(Rahul|Aman|Priya|Rohit|Amit|Mom|Dad|Boss|Team|Client|Alex|Sam|Neha|Vikram)\b/i
  );
  if (commonMatch) {
    return commonMatch[1];
  }
  return undefined;
}

function deriveSuggestedActions(params: {
  userText?: string;
  replyText: string;
  language: "hi" | "en";
  incomingNotification?: IncomingNotificationMeta;
}): SuggestedAction[] {
  const combined = `${params.userText || ""} ${params.replyText}`.trim();
  const lower = combined.toLowerCase();
  const isHindi = params.language !== "en";
  const contact = params.incomingNotification?.sender || extractContextContact(combined);
  const appName = params.incomingNotification?.appName || "WhatsApp";

  const results: SuggestedAction[] = [];
  const seenKinds = new Set<SuggestedActionKind>();

  const pushUnique = (item: SuggestedAction) => {
    if (seenKinds.has(item.kind) || results.length >= 4) return;
    seenKinds.add(item.kind);
    results.push(item);
  };

  if (params.incomingNotification) {
    pushUnique({
      id: `sug-${crypto.randomUUID()}`,
      kind: "auto_reply",
      label: `Auto Reply to ${params.incomingNotification.sender}`,
      sublabel: appName,
      targetName: params.incomingNotification.sender,
      appName,
      prompt: isHindi
        ? `P, ${appName} पर ${params.incomingNotification.sender} को मेरी तरफ से एक स्मार्ट और दोस्ताना auto-reply भेजो${params.incomingNotification.preview ? ` (उनके मैसेज "${params.incomingNotification.preview}" के संदर्भ में)` : ""} और मुझे बताओ।`
        : `P, compose and send a smart friendly auto-reply to ${params.incomingNotification.sender} on ${appName}${params.incomingNotification.preview ? ` regarding "${params.incomingNotification.preview}"` : ""} and confirm to me.`,
    });
  }

  const mentionsMeetingOrPlan =
    /meeting|meet|schedule|calendar|call|sync|catch up|chai|coffee|dinner|lunch|plan|tomorrow|evening|baje|बजे|मीटिंग|प्लान|चाय|कॉफी|मिलना|शाम|कल/i.test(
      combined
    );
  if (mentionsMeetingOrPlan) {
    pushUnique({
      id: `sug-${crypto.randomUUID()}`,
      kind: "schedule_meeting",
      label: contact ? `Schedule with ${contact}` : "Schedule Meeting",
      sublabel: "Calendar",
      targetName: contact,
      appName: "Google Calendar",
      prompt: isHindi
        ? `P, ${contact ? `${contact} के साथ ` : ""}इस बातचीत के हिसाब से Google Calendar में मीटिंग शेड्यूल करो और मेमोरी में याद रखो।`
        : `P, schedule a meeting${contact ? ` with ${contact}` : ""} on Google Calendar based on our last conversation and save it to memory.`,
    });
  }

  const mentionsMessaging =
    Boolean(params.incomingNotification) ||
    Boolean(contact) ||
    /message|msg|text|whatsapp|reply|chat|ping|send|बोल|मैसेज|भेज|बता|इंतज़ार|रहा/i.test(lower);
  if (mentionsMessaging) {
    if (!seenKinds.has("auto_reply")) {
      pushUnique({
        id: `sug-${crypto.randomUUID()}`,
        kind: "auto_reply",
        label: contact ? `Auto Reply · ${contact}` : "Auto Reply",
        sublabel: appName,
        targetName: contact,
        appName,
        prompt: isHindi
          ? `P, हमारी पिछली बातचीत के हिसाब से ${contact ? `${contact} को ` : ""}${appName} पर एक सही auto-reply तैयार करके भेजो।`
          : `P, draft and send an automatic context-aware reply${contact ? ` to ${contact}` : ""} on ${appName} based on our conversation.`,
      });
    }
    pushUnique({
      id: `sug-${crypto.randomUUID()}`,
      kind: "send_message",
      label: contact ? `Send Message · ${contact}` : "Send Message",
      sublabel: appName,
      targetName: contact,
      appName,
      prompt: isHindi
        ? `P, ${contact ? `${contact} को ` : ""}${appName} पर मैसेज भेजने के लिए तैयार करो।`
        : `P, open ${appName} and send a message${contact ? ` to ${contact}` : ""} based on what we just talked about.`,
    });
  }

  const mentionsAlarm =
    /alarm|wake|sleep|bed|morning|utho|neend|सुबह|नींद|अलार्म|उठ|सोना|बिस्तर/i.test(combined);
  if (mentionsAlarm) {
    pushUnique({
      id: `sug-${crypto.randomUUID()}`,
      kind: "set_alarm",
      label: "Set Alarm",
      sublabel: "Clock",
      appName: "Clock",
      prompt: isHindi
        ? "P, अभी के टाइम के हिसाब से मेरे लिए एक अलार्म सेट कर दो।"
        : "P, set an alarm for me based on what we just discussed.",
    });
  }

  const mentionsMusic =
    /song|music|spotify|youtube|play|chill|beats|gaana|gana|गाना|म्यूजिक/i.test(combined);
  if (mentionsMusic) {
    pushUnique({
      id: `sug-${crypto.randomUUID()}`,
      kind: "play_media",
      label: "Play Music",
      sublabel: "Spotify",
      appName: "Spotify",
      prompt: isHindi
        ? "P, Spotify खोलो और बढ़िया चिल गाने चलाओ।"
        : "P, open Spotify and play chill music matching the mood.",
    });
  }

  const mentionsMemory =
    /key|keys|wallet|remember|forget|address|location|password|important|चाबी|याद|रखना/i.test(
      combined
    );
  if (mentionsMemory) {
    pushUnique({
      id: `sug-${crypto.randomUUID()}`,
      kind: "save_memory",
      label: "Save to Memory",
      sublabel: "Vault",
      prompt: isHindi
        ? "P, अभी की ज़रूरी बात को मेमोरी में सेव कर लो।"
        : "P, save the important detail from our last message to my memory vault.",
    });
  }

  const mentionsMaps =
    /where|route|traffic|map|maps|direction|reach|office|ghar|रास्ता|कहाँ/i.test(combined);
  if (mentionsMaps) {
    pushUnique({
      id: `sug-${crypto.randomUUID()}`,
      kind: "open_maps",
      label: "Open Maps",
      sublabel: "Navigation",
      appName: "Google Maps",
      prompt: isHindi
        ? "P, Google Maps खोलकर रास्ता दिखाओ।"
        : "P, open Google Maps for directions.",
    });
  }

  const mentionsQr = /qr|qrcode|qr code|barcode|scan|upi|स्कैन|क्यूआर/i.test(combined);
  if (mentionsQr) {
    pushUnique({
      id: `sug-${crypto.randomUUID()}`,
      kind: "scan_qr",
      label: "Scan QR Code",
      sublabel: "Camera",
      prompt: isHindi ? "P, QR कोड स्कैन करो।" : "P, open the QR scanner.",
    });
  }

  // Ensure the bar always shows helpful contextual quick actions (3-4 max)
  if (results.length < 3) {
    pushUnique({
      id: `sug-${crypto.randomUUID()}`,
      kind: "schedule_meeting",
      label: "Schedule Meeting",
      sublabel: "Calendar",
      appName: "Google Calendar",
      prompt: isHindi
        ? "P, मेरी अगली मीटिंग या प्लान Google Calendar में शेड्यूल करो।"
        : "P, schedule a meeting on Google Calendar for my next plan.",
    });
  }
  if (results.length < 3) {
    pushUnique({
      id: `sug-${crypto.randomUUID()}`,
      kind: "send_message",
      label: "Send Message",
      sublabel: "WhatsApp",
      appName: "WhatsApp",
      prompt: isHindi
        ? "P, WhatsApp पर एक मैसेज भेजने में मेरी मदद करो।"
        : "P, help me send a message on WhatsApp.",
    });
  }
  if (results.length < 3) {
    pushUnique({
      id: `sug-${crypto.randomUUID()}`,
      kind: "scan_qr",
      label: "Scan QR",
      sublabel: "Camera",
      prompt: isHindi ? "P, QR कोड स्कैन करो।" : "P, open the QR scanner.",
    });
  }

  return results;
}

function shouldAttachTools(userText: string): boolean {
  return /remember|forget|memory|recall|save|note|open|launch|play|song|music|video|youtube|spotify|whatsapp|insta|instagram|map|maps|alarm|timer|clock|call|dial|phone|camera|setting|settings|gmail|mail|email|message|msg|text|send|search|find|color|colour|palette|theme|hud|sunset|night|morning|dark|warm|cool|fixed|auto|schedule|meeting|calendar|remind|reply|auto-reply|qr|qrcode|barcode|scan|याद|yad|याद रख|भूल|bhool|bhul|मेमोरी|नोट|सेव|खोल|khol|चला|chala|बजा|baja|गाना|gana|gaana|म्यूजिक|वीडियो|मैसेज|भेज|bhej|बोल दे|कॉल|फोटो|कैमरा|सेटिंग|अलार्म|सर्च|ढूँढ|ढूंढ|dhund|रंग|rang|थीम|कलर|मीटिंग|शेड्यूल|रिमाइंड|स्कैन|क्यूआर/i.test(
    userText
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  // Get full persisted state
  app.get("/api/pee/state", (_req, res) => {
    const store = readStore();
    res.json({
      ...store,
      elevenLabsAvailable: Boolean(process.env.ELEVENLABS_API_KEY),
    });
  });

  // Update settings
  app.post("/api/pee/settings", (req, res) => {
    const store = readStore();
    const {
      voiceName,
      banterLevel,
      banterIntensity,
      continuousListen,
      alwaysOnMic,
      unlimitedTalk,
      lowPowerMode,
      language,
      ttsProvider,
      voiceEmotion,
      hudPaletteMode,
      announceIncomingMsgs,
      autoReplyEnabled,
      timezone,
    } = req.body ?? {};
    if (voiceName === "Fenrir" || voiceName === "Puck" || voiceName === "Charon") {
      store.settings.voiceName = voiceName;
    }
    if (typeof banterIntensity === "number" && Number.isFinite(banterIntensity)) {
      const clamped = Math.round(Math.min(100, Math.max(0, banterIntensity)));
      store.settings.banterIntensity = clamped;
      store.settings.banterLevel = clamped >= 45 ? "playful" : "chill";
    } else if (banterLevel === "playful" || banterLevel === "chill") {
      store.settings.banterLevel = banterLevel;
      store.settings.banterIntensity = banterLevel === "playful" ? 70 : 25;
    }
    if (typeof alwaysOnMic === "boolean") {
      store.settings.alwaysOnMic = alwaysOnMic;
    }
    if (typeof unlimitedTalk === "boolean") {
      store.settings.unlimitedTalk = unlimitedTalk;
      store.settings.continuousListen = unlimitedTalk;
    } else if (typeof continuousListen === "boolean") {
      store.settings.continuousListen = continuousListen;
      store.settings.unlimitedTalk = continuousListen;
    }
    if (isValidLowPowerMode(lowPowerMode)) {
      store.settings.lowPowerMode = lowPowerMode;
    }
    if (language === "hi" || language === "en") {
      store.settings.language = language;
    }
    if (voiceEmotion === "auto" || voiceEmotion === "playful" || voiceEmotion === "serious") {
      store.settings.voiceEmotion = voiceEmotion;
    }
    if (isValidHudPaletteMode(hudPaletteMode)) {
      store.settings.hudPaletteMode = hudPaletteMode;
    }
    if (typeof announceIncomingMsgs === "boolean") {
      store.settings.announceIncomingMsgs = announceIncomingMsgs;
    }
    if (typeof autoReplyEnabled === "boolean") {
      store.settings.autoReplyEnabled = autoReplyEnabled;
    }
    if (typeof timezone === "string" && timezone.trim()) {
      store.settings.timezone = resolveSafeTimeZone(timezone.trim());
    }
    if (ttsProvider === "gemini" || ttsProvider === "elevenlabs") {
      if (ttsProvider === "elevenlabs" && !process.env.ELEVENLABS_API_KEY) {
        return res.status(400).json({
          error: "ELEVENLABS_API_KEY is not configured in Secrets. Using Gemini Flash TTS instead.",
        });
      }
      store.settings.ttsProvider = ttsProvider;
    }
    writeStore(store);
    res.json({ settings: store.settings });
  });

  // Wake-up greeting when P.I is turned ON
  app.post("/api/pee/wake", async (req, res) => {
    const wantStream = Boolean(req.body?.stream);
    try {
      const store = readStore();
      const requestedTz = req.body?.timezone ? String(req.body.timezone) : undefined;
      const tz = resolveSafeTimeZone(requestedTz || store.settings.timezone);
      if (requestedTz && tz !== store.settings.timezone) {
        store.settings.timezone = tz;
      }

      const ai = getAiClient();
      const isHindi = store.settings.language !== "en";
      const recentMessages = pruneToLastTwoDays(store.messages);
      const isFirstGreeting = recentMessages.length === 0;

      let rawGreeting = isHindi
        ? "अरे गौतम! मैं हूँ तुम्हारा पी, यानी P.I — Personal Intelligence! कैसे हो यार? सब बढ़िया? मुझे मिस किया क्या?"
        : "Hey Goutam! It's P, your Personal Intelligence! How are you? Everything good? Did you miss me?";

      if (!isFirstGreeting) {
        const cal = getLiveCalendarContext(tz);
        const wakePrompt = isHindi
          ? `गौतम ने अभी Power On बटन दबाकर तुम्हें (P.I — जिसे वह प्यार से P बुलाता है) जगाया है। अभी ${cal.weekdayHi}, ${cal.dayOfMonth} ${cal.monthHi} ${cal.year} और समय ${cal.timeEn} (${cal.timeOfDayHint}) है। गौतम को हिंदी में एक छोटा, मज़ेदार और दोस्ताना वेक-अप ग्रीटिंग बोलो (1-2 वाक्य, चाहो तो समय/दिन या पिछले 2 दिन की किसी बात का हल्का ज़िक्र भी कर सकते हो)।`
          : `Goutam just pressed the Power On button to wake you up (you are P.I, Personal Intelligence, whom he calls P). It is ${cal.weekdayEn}, ${cal.monthEn} ${cal.dayOfMonth}, ${cal.year} at ${cal.timeEn} (${cal.timeOfDayHint}). Say a short, energetic, fun wake-up greeting out loud to Goutam (1-2 sentences, playfully referencing the time, day, or recent chats if natural).`;

        const response = await generateChatResponse(ai, {
          contents: wakePrompt,
          preferLiteFast: true,
          config: {
            systemInstruction: buildPeeSystemInstruction(store, tz),
          },
        });
        if (response.text?.trim()) {
          rawGreeting = response.text.trim();
        }
      }

      const { text: greetingText, emotion } = parseToneAndCleanReply(
        rawGreeting,
        store.settings
      );

      const wakeMsg: ChatMessage = {
        id: `msg-${crypto.randomUUID()}`,
        role: "pee",
        text: greetingText,
        emotion,
        timestamp: new Date().toISOString(),
        suggestedActions: deriveSuggestedActions({
          replyText: greetingText,
          language: store.settings.language,
        }),
      };
      store.messages = pruneToLastTwoDays([...recentMessages, wakeMsg]);
      writeStore(store);

      if (wantStream) {
        res.socket?.setNoDelay(true);
        res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.flushHeaders();
        res.write(
          JSON.stringify({
            type: "reply",
            message: wakeMsg,
            emotion,
            voiceName: store.settings.voiceName,
            ttsProvider: store.settings.ttsProvider,
          }) + "\n"
        );
      }

      if (wantStream) {
        let streamedChunks = 0;
        let fallbackAudio: SynthesizedAudio | null = null;
        let ttsWarning: string | null = null;
        try {
          fallbackAudio = await synthesizeMaleVoiceStream(
            ai,
            greetingText,
            store.settings.voiceName,
            store.settings.language,
            store.settings.ttsProvider,
            emotion,
            (pcmBase64) => {
              streamedChunks += 1;
              res.write(
                JSON.stringify({
                  type: "audio_chunk",
                  pcmBase64,
                }) + "\n"
              );
            }
          );
        } catch (ttsErr) {
          ttsWarning = formatApiError(ttsErr).message;
        }

        if (streamedChunks > 0) {
          res.write(
            JSON.stringify({
              type: "audio_done",
              emotion,
              ttsWarning,
            }) + "\n"
          );
        } else {
          res.write(
            JSON.stringify({
              type: "audio",
              audioBase64: fallbackAudio?.audioBase64 ?? null,
              audioMimeType: fallbackAudio?.mimeType ?? "audio/wav",
              ttsProvider: fallbackAudio?.provider ?? store.settings.ttsProvider,
              emotion,
              ttsWarning,
            }) + "\n"
          );
        }
        res.end();
        return;
      }

      let audioBase64: string | null = null;
      let audioMimeType = "audio/wav";
      let resolvedProvider = store.settings.ttsProvider;
      let ttsWarning: string | null = null;
      try {
        const tts = await synthesizeMaleVoice(
          ai,
          greetingText,
          store.settings.voiceName,
          store.settings.language,
          store.settings.ttsProvider,
          emotion
        );
        audioBase64 = tts?.audioBase64 ?? null;
        audioMimeType = tts?.mimeType ?? "audio/wav";
        if (tts?.provider) resolvedProvider = tts.provider;
      } catch (ttsErr) {
        ttsWarning = formatApiError(ttsErr).message;
      }

      res.json({
        message: wakeMsg,
        audioBase64,
        audioMimeType,
        ttsProvider: resolvedProvider,
        emotion,
        voiceName: store.settings.voiceName,
        ttsWarning,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      if (wantStream && res.headersSent) {
        res.write(JSON.stringify({ type: "error", error: message }) + "\n");
        res.end();
        return;
      }
      res.status(status).json({ error: message });
    }
  });

  // Chat / voice command with function calling for Memory & Phone Control
  app.post("/api/pee/chat", async (req, res) => {
    const wantStream = Boolean(req.body?.stream);
    try {
      const userText = String(req.body?.text ?? "").trim();
      if (!userText) {
        return res.status(400).json({ error: "Please say or type something for P.I." });
      }

      const rawScreenImage = typeof req.body?.screenImageBase64 === "string"
        ? req.body.screenImageBase64.trim()
        : "";
      const cleanScreenBase64 = rawScreenImage.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
      const rawScreenMime = typeof req.body?.screenMimeType === "string"
        ? req.body.screenMimeType.trim()
        : "image/jpeg";
      const screenMimeType = ["image/jpeg", "image/png", "image/webp"].includes(rawScreenMime)
        ? rawScreenMime
        : "image/jpeg";
      const hasScreenImage = cleanScreenBase64.length > 32;

      const store = readStore();
      const requestedTz = req.body?.timezone ? String(req.body.timezone) : undefined;
      const tz = resolveSafeTimeZone(requestedTz || store.settings.timezone);
      if (requestedTz && tz !== store.settings.timezone) {
        store.settings.timezone = tz;
      }

      const ai = getAiClient();
      const recentMessages = pruneToLastTwoDays(store.messages);

      const userMsg: ChatMessage = {
        id: `msg-${crypto.randomUUID()}`,
        role: "user",
        text: userText,
        timestamp: new Date().toISOString(),
        hasScreenView: hasScreenImage || undefined,
      };

      const recentSlice = recentMessages.slice(-8);
      const historyContents: Array<{
        role: "user" | "model";
        parts: Array<
          | { text: string }
          | { inlineData: { mimeType: string; data: string } }
        >;
      }> = recentSlice.map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.text }],
      }));

      const currentUserParts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [];
      if (hasScreenImage) {
        currentUserParts.push({
          inlineData: {
            mimeType: screenMimeType,
            data: cleanScreenBase64,
          },
        });
      }
      currentUserParts.push({ text: userText });

      historyContents.push({
        role: "user",
        parts: currentUserParts,
      });

      const useTools = shouldAttachTools(userText);
      const tools = useTools
        ? [
            {
              functionDeclarations: [
                saveMemoryDeclaration,
                recallMemoryDeclaration,
                deleteMemoryDeclaration,
                controlPhoneAppDeclaration,
                setHudPaletteDeclaration,
                openQrScannerDeclaration,
              ],
            },
          ]
        : undefined;

      const peeMsgId = `msg-${crypto.randomUUID()}`;
      if (wantStream) {
        res.socket?.setNoDelay(true);
        res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.flushHeaders();
        res.write(
          JSON.stringify({
            type: "reply_start",
            userMessage: userMsg,
            peeMessageId: peeMsgId,
          }) + "\n"
        );
      }

      const systemInstruction = buildPeeSystemInstruction(store, tz, recentSlice.length);
      const chatConfig: Record<string, unknown> = { systemInstruction };
      if (tools) {
        chatConfig.tools = tools;
      }

      const preferLiteFast = !useTools && !hasScreenImage;
      const firstResponse = wantStream
        ? await generateChatResponseStream(ai, {
            contents: historyContents,
            config: chatConfig,
            preferLiteFast,
            onTextProgress: (visibleText) => {
              res.write(
                JSON.stringify({
                  type: "delta",
                  peeMessageId: peeMsgId,
                  text: visibleText,
                }) + "\n"
              );
            },
          })
        : await generateChatResponse(ai, {
            contents: historyContents,
            config: chatConfig,
            preferLiteFast,
          });

      const functionCalls = firstResponse.functionCalls;
      const triggeredActions: PhoneAction[] = [];
      const savedMemories: string[] = [];
      let qrActionTriggered = false;
      let replyText = firstResponse.text?.trim() || "";

      if (functionCalls && functionCalls.length > 0) {
        const previousContent =
          "candidateContent" in firstResponse
            ? firstResponse.candidateContent
            : firstResponse.candidates?.[0]?.content;
        const functionResponseParts: Array<{
          functionResponse: {
            id?: string;
            name: string;
            response: Record<string, unknown>;
          };
        }> = [];

        for (const call of functionCalls) {
          const args = (call.args || {}) as Record<string, unknown>;

          if (call.name === "save_memory") {
            const fact = String(args.fact || "").trim();
            const rawCat = String(args.category || "other");
            const category = (
              ["personal", "preference", "task", "location", "other"].includes(rawCat)
                ? rawCat
                : "other"
            ) as MemoryItem["category"];

            if (fact) {
              const newMemory: MemoryItem = {
                id: `mem-${crypto.randomUUID()}`,
                fact,
                category,
                createdAt: new Date().toISOString(),
              };
              store.memories.unshift(newMemory);
              savedMemories.push(fact);
            }

            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: "save_memory",
                response: { saved: true, fact },
              },
            });
          } else if (call.name === "recall_memory") {
            const query = String(args.query || "").toLowerCase();
            const matches = store.memories.filter(
              (m) =>
                m.fact.toLowerCase().includes(query) ||
                query
                  .split(/\s+/)
                  .some((word) => word.length > 2 && m.fact.toLowerCase().includes(word))
            );
            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: "recall_memory",
                response: {
                  matches: matches.length > 0 ? matches : store.memories,
                },
              },
            });
          } else if (call.name === "delete_memory") {
            const topic = String(args.topic || "").toLowerCase();
            const beforeCount = store.memories.length;
            store.memories = store.memories.filter(
              (m) => !m.fact.toLowerCase().includes(topic)
            );
            const removed = beforeCount - store.memories.length;
            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: "delete_memory",
                response: { deletedCount: removed },
              },
            });
          } else if (call.name === "control_phone_app") {
            const appName = String(args.appName || "Phone App");
            const rawAction = String(args.actionType || "open_app");
            const actionType = (
              [
                "open_app",
                "send_message",
                "play_media",
                "search",
                "set_alarm",
                "call",
                "toggle_setting",
              ].includes(rawAction)
                ? rawAction
                : "open_app"
            ) as PhoneAction["actionType"];
            const targetQuery = args.targetQuery ? String(args.targetQuery) : undefined;
            const messageText = args.messageText ? String(args.messageText) : undefined;
            const summary = String(args.summary || `Open ${appName}`);

            const { packageName, uriScheme, steps } = buildAppUriAndPackage(
              appName,
              actionType,
              targetQuery,
              messageText
            );

            const action: PhoneAction = {
              id: `act-${crypto.randomUUID()}`,
              appName,
              packageName,
              actionType,
              summary,
              steps,
              uriScheme,
              timestamp: new Date().toISOString(),
            };
            triggeredActions.push(action);
            store.actionLogs.unshift(action);
            store.actionLogs = store.actionLogs.slice(0, 30);

            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: "control_phone_app",
                response: {
                  dispatched: true,
                  appName,
                  packageName,
                  uriScheme,
                  steps,
                },
              },
            });
          } else if (call.name === "set_hud_palette") {
            const requestedMode = String(args.mode || "auto").toLowerCase();
            const mode: HudPaletteMode = isValidHudPaletteMode(requestedMode)
              ? requestedMode
              : "auto";
            store.settings.hudPaletteMode = mode;
            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: "set_hud_palette",
                response: {
                  updated: true,
                  hudPaletteMode: mode,
                },
              },
            });
          } else if (call.name === "open_qr_scanner") {
            qrActionTriggered = true;
            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: "open_qr_scanner",
                response: {
                  opened: true,
                  purpose: String(args.purpose || "general"),
                },
              },
            });
          }
        }

        if (previousContent && functionResponseParts.length > 0) {
          const secondContents = [
            ...historyContents,
            previousContent,
            {
              role: "user",
              parts: functionResponseParts,
            },
          ];
          const secondResponse = wantStream
            ? await generateChatResponseStream(ai, {
                contents: secondContents,
                preferLiteFast: !hasScreenImage,
                config: {
                  systemInstruction: buildPeeSystemInstruction(store, tz, recentSlice.length),
                },
                onTextProgress: (visibleText) => {
                  res.write(
                    JSON.stringify({
                      type: "delta",
                      peeMessageId: peeMsgId,
                      text: visibleText,
                    }) + "\n"
                  );
                },
              })
            : await generateChatResponse(ai, {
                contents: secondContents,
                preferLiteFast: !hasScreenImage,
                config: {
                  systemInstruction: buildPeeSystemInstruction(store, tz, recentSlice.length),
                },
              });
          replyText = secondResponse.text?.trim() || replyText || "Got it, Goutam!";
        }
      }

      if (!replyText) {
        replyText = "On it, Goutam!";
      }

      const { text: cleanReplyText, emotion } = parseToneAndCleanReply(
        replyText,
        store.settings
      );

      const peeMsg: ChatMessage = {
        id: peeMsgId,
        role: "pee",
        text: cleanReplyText,
        emotion,
        timestamp: new Date().toISOString(),
        actions: triggeredActions.length > 0 ? triggeredActions : undefined,
        memorySaved: savedMemories.length > 0 ? savedMemories : undefined,
        qrActionTriggered: qrActionTriggered || undefined,
        suggestedActions: deriveSuggestedActions({
          userText,
          replyText: cleanReplyText,
          language: store.settings.language,
        }),
      };

      store.messages = pruneToLastTwoDays([...recentMessages, userMsg, peeMsg]);
      writeStore(store);

      if (wantStream) {
        res.write(
          JSON.stringify({
            type: "reply",
            userMessage: userMsg,
            peeMessage: peeMsg,
            emotion,
            memories: store.memories,
            actionLogs: store.actionLogs,
            settings: store.settings,
          }) + "\n"
        );

        let streamedChunks = 0;
        let fallbackAudio: SynthesizedAudio | null = null;
        let ttsWarning: string | null = null;
        try {
          fallbackAudio = await synthesizeMaleVoiceStream(
            ai,
            cleanReplyText,
            store.settings.voiceName,
            store.settings.language,
            store.settings.ttsProvider,
            emotion,
            (pcmBase64) => {
              streamedChunks += 1;
              res.write(
                JSON.stringify({
                  type: "audio_chunk",
                  pcmBase64,
                }) + "\n"
              );
            }
          );
        } catch (ttsErr) {
          ttsWarning = formatApiError(ttsErr).message;
        }

        if (streamedChunks > 0) {
          res.write(
            JSON.stringify({
              type: "audio_done",
              emotion,
              ttsWarning,
            }) + "\n"
          );
        } else {
          res.write(
            JSON.stringify({
              type: "audio",
              audioBase64: fallbackAudio?.audioBase64 ?? null,
              audioMimeType: fallbackAudio?.mimeType ?? "audio/wav",
              emotion,
              ttsWarning,
            }) + "\n"
          );
        }
        res.end();
        return;
      }

      let audioBase64: string | null = null;
      let audioMimeType = "audio/wav";
      let ttsWarning: string | null = null;
      try {
        const tts = await synthesizeMaleVoice(
          ai,
          cleanReplyText,
          store.settings.voiceName,
          store.settings.language,
          store.settings.ttsProvider,
          emotion
        );
        audioBase64 = tts?.audioBase64 ?? null;
        audioMimeType = tts?.mimeType ?? "audio/wav";
      } catch (ttsErr) {
        ttsWarning = formatApiError(ttsErr).message;
        audioBase64 = null;
      }

      res.json({
        userMessage: userMsg,
        peeMessage: peeMsg,
        audioBase64,
        audioMimeType,
        emotion,
        ttsWarning,
        memories: store.memories,
        actionLogs: store.actionLogs,
        settings: store.settings,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      if (wantStream && res.headersSent) {
        res.write(JSON.stringify({ type: "error", error: message }) + "\n");
        res.end();
        return;
      }
      res.status(status).json({ error: message });
    }
  });

  // Synthesize male voice audio via Gemini Flash TTS or ElevenLabs with emotion
  app.post("/api/pee/speak", async (req, res) => {
    try {
      const text = String(req.body?.text ?? "").trim();
      if (!text) {
        return res.status(400).json({ error: "No text provided for speech synthesis." });
      }
      const store = readStore();
      const requestedVoice = req.body?.voiceName;
      const voiceName =
        requestedVoice === "Fenrir" ||
        requestedVoice === "Puck" ||
        requestedVoice === "Charon"
          ? requestedVoice
          : store.settings.voiceName;

      const requestedEmotion = req.body?.emotion;
      const emotion: VoiceEmotion =
        requestedEmotion === "playful" ||
        requestedEmotion === "serious" ||
        requestedEmotion === "warm"
          ? requestedEmotion
          : store.settings.voiceEmotion === "playful" ||
            store.settings.voiceEmotion === "serious"
          ? store.settings.voiceEmotion
          : "warm";

      const ai = getAiClient();
      const tts = await synthesizeMaleVoice(
        ai,
        text,
        voiceName,
        store.settings.language,
        store.settings.ttsProvider,
        emotion
      );
      if (!tts?.audioBase64) {
        return res.status(500).json({ error: "TTS returned empty audio." });
      }
      res.json({
        audioBase64: tts.audioBase64,
        mimeType: tts.mimeType,
        provider: tts.provider,
        emotion,
        voiceName,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Incoming message notification webhook (from Android NotificationListenerService or HUD)
  app.post("/api/pee/incoming-message", async (req, res) => {
    try {
      const sender = String(req.body?.sender ?? "").trim();
      const appName = String(req.body?.appName ?? "Message").trim() || "Message";
      const preview = String(req.body?.preview ?? "").trim();
      const fromBrowser = Boolean(req.body?.fromBrowser);

      if (!sender) {
        return res.status(400).json({ error: "Sender name is required." });
      }

      const store = readStore();
      if (!store.settings.announceIncomingMsgs && !fromBrowser) {
        return res.json({ skipped: true, reason: "Incoming message alerts disabled." });
      }

      const isHindi = store.settings.language !== "en";
      let rawAnnouncement = isHindi
        ? preview
          ? `[TONE:warm] गौतम, ${appName} पर ${sender} का मैसेज आया है, वह लिख रहे हैं: ${preview}`
          : `[TONE:warm] गौतम, सुनो! ${appName} पर ${sender} ने मैसेज भेजा है।`
        : preview
        ? `[TONE:warm] Hey Goutam, ${sender} just messaged you on ${appName}: ${preview}`
        : `[TONE:warm] Hey Goutam, you just got a message from ${sender} on ${appName}.`;

      try {
        const ai = getAiClient();
        const prompt = isHindi
          ? `गौतम अभी तुमसे (P.I / P) बात कर रहा है और अचानक उसके फोन पर नया मैसेज आया है। भेजने वाला (Sender): "${sender}", ऐप: "${appName}"${preview ? `, मैसेज: "${preview}"` : ""}। गौतम को 1 छोटे वाक्य में प्यार से बताओ कि किसने और किस ऐप पर मैसेज भेजा है (और अगर मैसेज टेक्स्ट दिया है तो संक्षेप में वह भी बता दो)।`
          : `Goutam is talking with you (P.I / P) right now and a new notification just arrived. Sender: "${sender}", App: "${appName}"${preview ? `, Message: "${preview}"` : ""}. In 1 short friendly sentence, tell Goutam who sent the message and on which app (and briefly mention what it says if provided).`;

        const response = await generateChatResponse(ai, {
          contents: prompt,
          config: {
            systemInstruction: buildPeeSystemInstruction(store, store.settings.timezone),
          },
        });
        if (response.text?.trim()) {
          rawAnnouncement = response.text.trim();
        }
      } catch {
        // Fallback template already clearly states sender and app
      }

      const { text: cleanAnnouncement, emotion } = parseToneAndCleanReply(
        rawAnnouncement,
        store.settings
      );

      const autoReplyActions: PhoneAction[] = [];
      let autoRepliedNote = "";
      if (store.settings.autoReplyEnabled) {
        const autoReplyText = isHindi
          ? preview
            ? `हाय ${sender}, गौतम अभी व्यस्त है — आपका मैसेज मिल गया है, वह थोड़ी देर में जवाब देगा!`
            : `हाय ${sender}, गौतम अभी थोड़ा बिज़ी है, जल्दी ही आपसे बात करेगा!`
          : preview
          ? `Hey ${sender}, Goutam got your message and will reply right back shortly!`
          : `Hey ${sender}, Goutam is tied up right now and will get back to you soon!`;

        const { packageName, uriScheme, steps } = buildAppUriAndPackage(
          appName,
          "send_message",
          sender,
          autoReplyText
        );
        const action: PhoneAction = {
          id: `act-${crypto.randomUUID()}`,
          appName,
          packageName,
          actionType: "send_message",
          summary: `Auto-reply to ${sender} on ${appName}`,
          steps,
          uriScheme,
          timestamp: new Date().toISOString(),
        };
        autoReplyActions.push(action);
        store.actionLogs.unshift(action);
        store.actionLogs = store.actionLogs.slice(0, 30);
        autoRepliedNote = isHindi
          ? ` मैंने ${sender} को ऑटो-रिप्लाई भी भेज दिया है।`
          : ` I also sent an auto-reply to ${sender}.`;
      }

      const finalAnnouncement = `${cleanAnnouncement}${autoRepliedNote}`.trim();

      const peeMsg: ChatMessage = {
        id: `msg-${crypto.randomUUID()}`,
        role: "pee",
        text: finalAnnouncement,
        emotion,
        incomingNotification: {
          sender,
          appName,
          preview: preview || undefined,
        },
        actions: autoReplyActions.length > 0 ? autoReplyActions : undefined,
        suggestedActions: deriveSuggestedActions({
          replyText: finalAnnouncement,
          language: store.settings.language,
          incomingNotification: {
            sender,
            appName,
            preview: preview || undefined,
          },
        }),
        timestamp: new Date().toISOString(),
      };

      const recentMessages = pruneToLastTwoDays(store.messages);
      store.messages = pruneToLastTwoDays([...recentMessages, peeMsg]);
      writeStore(store);

      let audioBase64: string | null = null;
      let audioMimeType = "audio/wav";
      let ttsWarning: string | null = null;
      try {
        const ai = getAiClient();
        const tts = await synthesizeMaleVoice(
          ai,
          finalAnnouncement,
          store.settings.voiceName,
          store.settings.language,
          store.settings.ttsProvider,
          emotion
        );
        audioBase64 = tts?.audioBase64 ?? null;
        audioMimeType = tts?.mimeType ?? "audio/wav";
      } catch (ttsErr) {
        ttsWarning = formatApiError(ttsErr).message;
      }

      if (!fromBrowser) {
        pendingAnnouncements.push({
          peeMessage: peeMsg,
          audioBase64,
          audioMimeType,
          emotion,
          ttsWarning,
        });
        if (pendingAnnouncements.length > 20) {
          pendingAnnouncements.shift();
        }
      }

      res.json({
        peeMessage: peeMsg,
        audioBase64,
        audioMimeType,
        emotion,
        ttsWarning,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Poll pending incoming message announcements pushed by Android NotificationListenerService
  app.get("/api/pee/notifications/pending", (_req, res) => {
    const items = pendingAnnouncements.splice(0, pendingAnnouncements.length);
    res.json({ items });
  });

  // Low-battery (<15%) alert spoken by P.I to Goutam
  app.post("/api/pee/battery-alert", async (req, res) => {
    try {
      const rawLevel = Number(req.body?.level);
      const level = Number.isFinite(rawLevel)
        ? Math.round(Math.min(100, Math.max(1, rawLevel)))
        : 14;
      const isCharging = Boolean(req.body?.isCharging);

      const store = readStore();
      const requestedTz = req.body?.timezone ? String(req.body.timezone) : undefined;
      const tz = resolveSafeTimeZone(requestedTz || store.settings.timezone);
      const isHindi = store.settings.language !== "en";

      let rawAlert = isHindi
        ? `[TONE:serious] गौतम, ध्यान दो! तुम्हारे फोन की बैटरी सिर्फ ${level} प्रतिशत बची है${isCharging ? "" : ", चार्जर लगा लो"}। मैंने बैटरी बचाने के लिए लो-पावर मोड में बैकग्राउंड पोलिंग धीमी कर दी है।`
        : `[TONE:serious] Heads up Goutam! Your battery just dropped to ${level}%${isCharging ? "" : "—plug in your charger soon"}. I slowed down background polling in Low-Power Mode to save juice.`;

      try {
        const ai = getAiClient();
        const prompt = isHindi
          ? `गौतम के फोन की बैटरी ${level}% (15% से नीचे) गिर गई है${isCharging ? " (चार्जिंग पर है)" : ""}। उसे 1-2 छोटे वाक्यों में प्यार और थोड़ी चिंता से बताओ कि बैटरी 15% से कम हो गई है और तुमने Low-Power Mode में बैकग्राउंड पोलिंग धीमी कर दी है ताकि बैटरी बचे।`
          : `Goutam's device battery just dropped to ${level}% (below 15%)${isCharging ? " (currently charging)" : ""}. In 1-2 short buddy sentences, alert Goutam that his battery is below 15% and let him know you enabled Low-Power Mode to slow background polling and save power.`;

        const response = await generateChatResponse(ai, {
          contents: prompt,
          preferLiteFast: true,
          config: {
            systemInstruction: buildPeeSystemInstruction(store, tz),
          },
        });
        if (response.text?.trim()) {
          rawAlert = response.text.trim();
        }
      } catch {
        // Fallback localized alert already crafted above
      }

      const { text: cleanAlert, emotion } = parseToneAndCleanReply(
        rawAlert,
        store.settings
      );

      const peeMsg: ChatMessage = {
        id: `msg-${crypto.randomUUID()}`,
        role: "pee",
        text: cleanAlert,
        emotion,
        timestamp: new Date().toISOString(),
        suggestedActions: deriveSuggestedActions({
          replyText: cleanAlert,
          language: store.settings.language,
        }),
      };

      const recentMessages = pruneToLastTwoDays(store.messages);
      store.messages = pruneToLastTwoDays([...recentMessages, peeMsg]);
      writeStore(store);

      let audioBase64: string | null = null;
      let audioMimeType = "audio/wav";
      let ttsWarning: string | null = null;
      try {
        const ai = getAiClient();
        const tts = await synthesizeMaleVoice(
          ai,
          cleanAlert,
          store.settings.voiceName,
          store.settings.language,
          store.settings.ttsProvider,
          emotion
        );
        audioBase64 = tts?.audioBase64 ?? null;
        audioMimeType = tts?.mimeType ?? "audio/wav";
      } catch (ttsErr) {
        ttsWarning = formatApiError(ttsErr).message;
      }

      res.json({
        peeMessage: peeMsg,
        audioBase64,
        audioMimeType,
        emotion,
        ttsWarning,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Analyze decoded QR payload and stream/speak P.I's response
  app.post("/api/pee/qr-scan", async (req, res) => {
    const wantStream = Boolean(req.body?.stream);
    try {
      const qrText = String(req.body?.qrText ?? "").trim();
      if (!qrText) {
        return res.status(400).json({ error: "QR payload cannot be empty." });
      }

      const store = readStore();
      const requestedTz = req.body?.timezone ? String(req.body.timezone) : undefined;
      const tz = resolveSafeTimeZone(requestedTz || store.settings.timezone);
      const isHindi = store.settings.language !== "en";
      const recentMessages = pruneToLastTwoDays(store.messages);

      const userMsg: ChatMessage = {
        id: `msg-${crypto.randomUUID()}`,
        role: "user",
        text: isHindi ? `QR स्कैन किया: ${qrText}` : `Scanned QR: ${qrText}`,
        timestamp: new Date().toISOString(),
        qrPayload: qrText,
      };

      const qrActions: PhoneAction[] = [];
      const lowerQr = qrText.toLowerCase();
      if (lowerQr.startsWith("upi://")) {
        const upiParams = new URLSearchParams(qrText.split("?")[1] || "");
        const payee = upiParams.get("pn") || upiParams.get("pa") || "UPI Payee";
        const amount = upiParams.get("am");
        qrActions.push({
          id: `act-${crypto.randomUUID()}`,
          appName: "UPI Payment",
          packageName: "com.google.android.apps.nbu.paisa.user",
          actionType: "open_app",
          summary: amount ? `Pay ₹${amount} to ${payee}` : `Pay ${payee} via UPI`,
          steps: [
            `Open UPI intent for ${payee}`,
            amount ? `Verify amount ₹${amount}` : "Enter amount and confirm UPI PIN",
          ],
          uriScheme: qrText,
          timestamp: new Date().toISOString(),
        });
      } else if (/^https?:\/\//i.test(qrText)) {
        let host = qrText;
        try {
          host = new URL(qrText).hostname;
        } catch {
          // keep raw
        }
        qrActions.push({
          id: `act-${crypto.randomUUID()}`,
          appName: "Browser",
          packageName: "com.android.chrome",
          actionType: "open_app",
          summary: `Open link (${host})`,
          steps: [`Open ${qrText} in browser`],
          uriScheme: qrText,
          timestamp: new Date().toISOString(),
        });
      } else if (lowerQr.startsWith("tel:") || lowerQr.startsWith("mailto:")) {
        const isCall = lowerQr.startsWith("tel:");
        qrActions.push({
          id: `act-${crypto.randomUUID()}`,
          appName: isCall ? "Phone" : "Gmail",
          packageName: isCall ? "com.google.android.dialer" : "com.google.android.gm",
          actionType: isCall ? "call" : "send_message",
          summary: isCall ? `Call ${qrText.slice(4)}` : `Email ${qrText.slice(7)}`,
          steps: [`Launch ${isCall ? "Dialer" : "Mail"} with ${qrText}`],
          uriScheme: qrText,
          timestamp: new Date().toISOString(),
        });
      }

      if (qrActions.length > 0) {
        store.actionLogs.unshift(...qrActions);
        store.actionLogs = store.actionLogs.slice(0, 30);
      }

      const ai = getAiClient();
      const peeMsgId = `msg-${crypto.randomUUID()}`;
      if (wantStream) {
        res.socket?.setNoDelay(true);
        res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.flushHeaders();
        res.write(
          JSON.stringify({
            type: "reply_start",
            userMessage: userMsg,
            peeMessageId: peeMsgId,
          }) + "\n"
        );
      }

      const qrPrompt = isHindi
        ? `गौतम ने अभी-अभी कैमरे से यह QR कोड स्कैन किया है: "${qrText}"। बताओ कि इस QR कोड में क्या है (जैसे UPI पेमेंट, वेबसाइट लिंक, Wi-Fi पासवर्ड, कॉन्टैक्ट या टेक्स्ट), और 1-2 छोटे मज़ेदार वाक्यों में तुरंत सही जवाब व सुझाव दो।`
        : `Goutam just scanned this QR code on command: "${qrText}". Explain clearly what this QR code contains (e.g., UPI payment details, website URL, Wi-Fi credentials, contact, or plain text) and give a crisp, helpful 1-2 sentence buddy response.`;

      let rawReply = isHindi
        ? `[TONE:warm] गौतम, ये QR स्कैन हो गया है: ${qrText}`
        : `[TONE:warm] Got it Goutam, that QR code reads: ${qrText}`;

      try {
        const response = wantStream
          ? await generateChatResponseStream(ai, {
              contents: qrPrompt,
              preferLiteFast: true,
              config: {
                systemInstruction: buildPeeSystemInstruction(store, tz),
              },
              onTextProgress: (visibleText) => {
                res.write(
                  JSON.stringify({
                    type: "delta",
                    peeMessageId: peeMsgId,
                    text: visibleText,
                  }) + "\n"
                );
              },
            })
          : await generateChatResponse(ai, {
              contents: qrPrompt,
              preferLiteFast: true,
              config: {
                systemInstruction: buildPeeSystemInstruction(store, tz),
              },
            });
        if (response.text?.trim()) {
          rawReply = response.text.trim();
        }
      } catch {
        // Fallback summary already crafted above
      }

      const { text: cleanReplyText, emotion } = parseToneAndCleanReply(
        rawReply,
        store.settings
      );

      const peeMsg: ChatMessage = {
        id: peeMsgId,
        role: "pee",
        text: cleanReplyText,
        emotion,
        timestamp: new Date().toISOString(),
        qrPayload: qrText,
        actions: qrActions.length > 0 ? qrActions : undefined,
        suggestedActions: deriveSuggestedActions({
          userText: qrText,
          replyText: cleanReplyText,
          language: store.settings.language,
        }),
      };

      store.messages = pruneToLastTwoDays([...recentMessages, userMsg, peeMsg]);
      writeStore(store);

      if (wantStream) {
        res.write(
          JSON.stringify({
            type: "reply",
            userMessage: userMsg,
            peeMessage: peeMsg,
            emotion,
            memories: store.memories,
            actionLogs: store.actionLogs,
            settings: store.settings,
          }) + "\n"
        );

        let streamedChunks = 0;
        let fallbackAudio: SynthesizedAudio | null = null;
        let ttsWarning: string | null = null;
        try {
          fallbackAudio = await synthesizeMaleVoiceStream(
            ai,
            cleanReplyText,
            store.settings.voiceName,
            store.settings.language,
            store.settings.ttsProvider,
            emotion,
            (pcmBase64) => {
              streamedChunks += 1;
              res.write(
                JSON.stringify({
                  type: "audio_chunk",
                  pcmBase64,
                }) + "\n"
              );
            }
          );
        } catch (ttsErr) {
          ttsWarning = formatApiError(ttsErr).message;
        }

        if (streamedChunks > 0) {
          res.write(
            JSON.stringify({
              type: "audio_done",
              emotion,
              ttsWarning,
            }) + "\n"
          );
        } else {
          res.write(
            JSON.stringify({
              type: "audio",
              audioBase64: fallbackAudio?.audioBase64 ?? null,
              audioMimeType: fallbackAudio?.mimeType ?? "audio/wav",
              emotion,
              ttsWarning,
            }) + "\n"
          );
        }
        res.end();
        return;
      }

      let audioBase64: string | null = null;
      let audioMimeType = "audio/wav";
      let ttsWarning: string | null = null;
      try {
        const tts = await synthesizeMaleVoice(
          ai,
          cleanReplyText,
          store.settings.voiceName,
          store.settings.language,
          store.settings.ttsProvider,
          emotion
        );
        audioBase64 = tts?.audioBase64 ?? null;
        audioMimeType = tts?.mimeType ?? "audio/wav";
      } catch (ttsErr) {
        ttsWarning = formatApiError(ttsErr).message;
      }

      res.json({
        userMessage: userMsg,
        peeMessage: peeMsg,
        audioBase64,
        audioMimeType,
        emotion,
        ttsWarning,
        actionLogs: store.actionLogs,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      if (wantStream && res.headersSent) {
        res.write(JSON.stringify({ type: "error", error: message }) + "\n");
        res.end();
        return;
      }
      res.status(status).json({ error: message });
    }
  });

  // Transcribe voice recording via Gemini
  app.post("/api/pee/transcribe", async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body ?? {};
      if (!audioBase64) {
        return res.status(400).json({ error: "Missing audio payload." });
      }
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: String(mimeType || "audio/webm"),
                data: String(audioBase64),
              },
            },
            {
              text: "Transcribe Goutam's spoken command accurately (it may be in Hindi, Hinglish, or English). Return only the transcribed words.",
            },
          ],
        },
      });
      res.json({ text: response.text?.trim() || "" });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Direct memory CRUD
  app.post("/api/pee/memories", (req, res) => {
    const fact = String(req.body?.fact ?? "").trim();
    const rawCat = String(req.body?.category ?? "other");
    if (!fact) {
      return res.status(400).json({ error: "Memory text cannot be empty." });
    }
    const category = (
      ["personal", "preference", "task", "location", "other"].includes(rawCat)
        ? rawCat
        : "other"
    ) as MemoryItem["category"];

    const store = readStore();
    const item: MemoryItem = {
      id: `mem-${crypto.randomUUID()}`,
      fact,
      category,
      createdAt: new Date().toISOString(),
    };
    store.memories.unshift(item);
    writeStore(store);
    res.json({ memory: item, memories: store.memories });
  });

  app.delete("/api/pee/memories/:id", (req, res) => {
    const store = readStore();
    store.memories = store.memories.filter((m) => m.id !== req.params.id);
    writeStore(store);
    res.json({ memories: store.memories });
  });

  // Clear conversation chat only (preserve memories)
  app.post("/api/pee/reset-chat", (_req, res) => {
    const store = readStore();
    store.messages = [];
    writeStore(store);
    res.json({ messages: [] });
  });

  // Execute manual quick app control from Phone Apps tab
  app.post("/api/pee/apps/dispatch", (req, res) => {
    const { appName, actionType, targetQuery, messageText, summary } = req.body ?? {};
    if (!appName) {
      return res.status(400).json({ error: "appName is required." });
    }
    const store = readStore();
    const resolvedAction = (actionType || "open_app") as PhoneAction["actionType"];
    const { packageName, uriScheme, steps } = buildAppUriAndPackage(
      String(appName),
      resolvedAction,
      targetQuery ? String(targetQuery) : undefined,
      messageText ? String(messageText) : undefined
    );
    const action: PhoneAction = {
      id: `act-${crypto.randomUUID()}`,
      appName: String(appName),
      packageName,
      actionType: resolvedAction,
      summary: String(summary || `Open ${appName}`),
      steps,
      uriScheme,
      timestamp: new Date().toISOString(),
    };
    store.actionLogs.unshift(action);
    store.actionLogs = store.actionLogs.slice(0, 30);
    writeStore(store);
    res.json({ action, actionLogs: store.actionLogs });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Pee assistant server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
