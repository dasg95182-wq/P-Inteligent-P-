import {
  MessageSquare,
  Music,
  Play,
  MapPin,
  Phone,
  AlarmClock,
  Camera,
  Settings,
  Mail,
  ExternalLink,
} from "lucide-react";
import type { PhoneAction } from "../types/pee";

interface PhoneAppsHubProps {
  actionLogs: PhoneAction[];
  onTriggerApp: (payload: {
    appName: string;
    actionType: PhoneAction["actionType"];
    targetQuery?: string;
    messageText?: string;
    summary: string;
  }) => Promise<void>;
}

const APP_SHORTCUTS: {
  appName: string;
  packageName: string;
  actionType: PhoneAction["actionType"];
  targetQuery?: string;
  messageText?: string;
  summary: string;
  subtitle: string;
  icon: typeof MessageSquare;
}[] = [
  {
    appName: "WhatsApp",
    packageName: "com.whatsapp",
    actionType: "send_message",
    messageText: "Hey, running 10 mins late!",
    summary: "Open WhatsApp with quick message",
    subtitle: "Send message or open chats",
    icon: MessageSquare,
  },
  {
    appName: "Spotify",
    packageName: "com.spotify.music",
    actionType: "play_media",
    targetQuery: "Chill lo-fi beats",
    summary: "Play Chill lo-fi beats on Spotify",
    subtitle: "Search & stream music",
    icon: Music,
  },
  {
    appName: "YouTube",
    packageName: "com.google.android.youtube",
    actionType: "search",
    targetQuery: "Tech news today",
    summary: "Search YouTube for Tech news today",
    subtitle: "Search & launch videos",
    icon: Play,
  },
  {
    appName: "Google Maps",
    packageName: "com.google.android.apps.maps",
    actionType: "search",
    targetQuery: "Coffee near me",
    summary: "Navigate to Coffee near me",
    subtitle: "Navigation & nearby search",
    icon: MapPin,
  },
  {
    appName: "Phone",
    packageName: "com.google.android.dialer",
    actionType: "call",
    summary: "Open Phone Dialer",
    subtitle: "Start a voice call",
    icon: Phone,
  },
  {
    appName: "Clock",
    packageName: "com.google.android.deskclock",
    actionType: "set_alarm",
    targetQuery: "7:00 AM",
    summary: "Set alarm for 7:00 AM",
    subtitle: "Alarms & timers",
    icon: AlarmClock,
  },
  {
    appName: "Camera",
    packageName: "com.android.camera2",
    actionType: "open_app",
    summary: "Open Android Camera",
    subtitle: "Launch photo capture",
    icon: Camera,
  },
  {
    appName: "Settings",
    packageName: "com.android.settings",
    actionType: "toggle_setting",
    targetQuery: "Wi-Fi & Bluetooth",
    summary: "Open Android Settings",
    subtitle: "System & connectivity",
    icon: Settings,
  },
  {
    appName: "Gmail",
    packageName: "com.google.android.gm",
    actionType: "open_app",
    summary: "Open Gmail compose",
    subtitle: "Draft or check email",
    icon: Mail,
  },
];

export function PhoneAppsHub({ actionLogs, onTriggerApp }: PhoneAppsHubProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-2xl font-semibold text-white">
          Phone App Control
        </h2>
        <p className="text-sm text-slate-400 max-w-2xl">
          Say commands like "Open WhatsApp and text Rahul" or "Play lo-fi on Spotify", or trigger app intents directly below.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {APP_SHORTCUTS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.appName}
              type="button"
              onClick={() =>
                onTriggerApp({
                  appName: item.appName,
                  actionType: item.actionType,
                  targetQuery: item.targetQuery,
                  messageText: item.messageText,
                  summary: item.summary,
                })
              }
              className="flex items-center gap-3.5 p-4 rounded-[22px] liquid-glass hover:border-[var(--hud-border-accent)] hover:brightness-110 text-left transition-all min-h-[68px] cursor-pointer"
            >
              <div className="w-10 h-10 rounded-2xl liquid-glass-subtle text-[var(--hud-accent-text)] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white truncate">
                  {item.appName}
                </p>
                <p className="text-xs text-slate-300/80 truncate mt-0.5">
                  {item.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="space-y-3">
        <h3 className="font-display text-lg font-semibold text-white">
          Recent App Actions
        </h3>
        <div className="rounded-[26px] liquid-glass liquid-divide overflow-hidden">
          {actionLogs.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-300">
              No app commands dispatched yet. Ask P to open an app or tap one above.
            </div>
          ) : (
            actionLogs.map((act) => (
              <div key={act.id} className="p-4 sm:p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {act.summary}
                    </p>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-300/80">
                      <span className="font-mono-tabular">{act.packageName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {new Date(act.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  </div>
                  <a
                    href={act.uriScheme}
                    target="_top"
                    className="min-h-[40px] px-3.5 py-2 rounded-2xl liquid-glass-btn text-[var(--hud-accent-text)] text-xs font-medium inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                  >
                    <span>Launch Intent</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
                <ol className="space-y-1 text-xs text-slate-300 pl-4 list-decimal">
                  {act.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
