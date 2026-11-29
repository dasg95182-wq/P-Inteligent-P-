export type MaleVoiceName = "Fenrir" | "Puck" | "Charon";

export type AppTab = "assistant" | "memory" | "apps" | "settings" | "android";

export type PeeStatus = "off" | "waking" | "listening" | "thinking" | "speaking" | "idle";

export interface MemoryItem {
  id: string;
  fact: string;
  category: "personal" | "preference" | "task" | "location" | "other";
  createdAt: string;
}

export interface PhoneAction {
  id: string;
  appName: string;
  packageName: string;
  actionType: "open_app" | "send_message" | "play_media" | "search" | "set_alarm" | "call" | "toggle_setting";
  summary: string;
  steps: string[];
  uriScheme: string;
  timestamp: string;
}

export type VoiceEmotion = "playful" | "serious" | "warm";

export type VoiceEmotionMode = "auto" | "playful" | "serious";

export type HudPaletteMode = "auto" | "morning" | "day" | "sunset" | "night" | "fixed";

export type HudPalettePhase = "morning" | "day" | "sunset" | "night" | "fixed";

export type LowPowerMode = "auto" | "on" | "off";

export interface IncomingNotificationMeta {
  sender: string;
  appName: string;
  preview?: string;
}

export type SuggestedActionKind =
  | "schedule_meeting"
  | "send_message"
  | "auto_reply"
  | "set_alarm"
  | "save_memory"
  | "play_media"
  | "call"
  | "open_maps"
  | "scan_qr";

export interface SuggestedAction {
  id: string;
  kind: SuggestedActionKind;
  label: string;
  sublabel?: string;
  prompt: string;
  targetName?: string;
  appName?: string;
}

export interface ChatMessage {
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

export interface PeeSettings {
  voiceName: MaleVoiceName;
  banterLevel: "playful" | "chill";
  banterIntensity: number;
  continuousListen: boolean;
  alwaysOnMic?: boolean;
  unlimitedTalk?: boolean;
  lowPowerMode?: LowPowerMode;
  language: "hi" | "en";
  ttsProvider: "gemini" | "elevenlabs";
  voiceEmotion: VoiceEmotionMode;
  hudPaletteMode: HudPaletteMode;
  announceIncomingMsgs: boolean;
  autoReplyEnabled?: boolean;
  timezone?: string;
}

export interface PeeStateResponse {
  memories: MemoryItem[];
  messages: ChatMessage[];
  actionLogs: PhoneAction[];
  settings: PeeSettings;
  elevenLabsAvailable?: boolean;
}
