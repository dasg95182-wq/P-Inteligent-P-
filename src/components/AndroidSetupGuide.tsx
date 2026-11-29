import { useState } from "react";
import { Check, Copy, ShieldAlert } from "lucide-react";

const PERMISSIONS_LIST = [
  {
    name: "Foreground Service & Microphone",
    androidPermission: "FOREGROUND_SERVICE_MICROPHONE + RECORD_AUDIO",
    why: "Required so P.I ('P') keeps listening and speaking even after you lock your phone screen.",
    howToEnable:
      "Android Settings > Apps > P.I > Permissions > Microphone > Allow all the time.",
    webStatus: "Active while browser tab is open; Wake Lock keeps screen/audio alive.",
  },
  {
    name: "Screen Capture & Live Vision (MediaProjection)",
    androidPermission: "FOREGROUND_SERVICE_MEDIA_PROJECTION",
    why: "Lets P.I see your phone screen (clock, status bar, calendar, or open apps) so P can tell you time, date, weekday, month, year, or read what's on screen.",
    howToEnable:
      "Tap 'Start now' on Android's screen-projection dialog when enabling Screen View in P.I.",
    webStatus: "Active via Share Screen button or Live Clock Screen HUD.",
  },
  {
    name: "Ignore Battery Optimizations",
    androidPermission: "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
    why: "Prevents Android Doze mode from pausing P.I in the background when the screen is off.",
    howToEnable:
      "Android Settings > Apps > P.I > App battery usage > Unrestricted.",
    webStatus: "Native Android APK setting (not controlled by Chrome).",
  },
  {
    name: "Accessibility Service (Cross-App Control)",
    androidPermission: "BIND_ACCESSIBILITY_SERVICE",
    why: "Allows P.I to open other apps and tap buttons, search bars, or Send inside WhatsApp, Spotify, or Settings.",
    howToEnable:
      "Android Settings > Accessibility > Installed apps > P.I Assistant > Turn On.",
    webStatus: "Web preview uses Intent URIs; full in-app clicks require native AccessibilityService.",
  },
  {
    name: "Notification Access (Incoming Message Sender)",
    androidPermission: "BIND_NOTIFICATION_LISTENER_SERVICE",
    why: "Allows P.I to detect who sent a WhatsApp, SMS, Instagram, or Gmail message while you are talking to P and announce the sender name out loud.",
    howToEnable:
      "Android Settings > Notifications > Notification access > P.I > Allow.",
    webStatus: "Use Test Alert or Android webhook (/api/pee/incoming-message) while talking.",
  },
  {
    name: "Display Over Other Apps",
    androidPermission: "SYSTEM_ALERT_WINDOW",
    why: "Optional permission to show P's floating voice indicator while another app is open.",
    howToEnable:
      "Android Settings > Apps > P.I > Display over other apps > Allow.",
    webStatus: "Native Android APK setting.",
  },
];

const CODE_SNIPPETS: Record<"manifest" | "foreground" | "accessibility" | "notifications", { label: string; code: string }> = {
  manifest: {
    label: "AndroidManifest.xml",
    code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.RECORD_AUDIO" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE" />
  <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION" />
  <uses-permission android:name="android.permission.WAKE_LOCK" />
  <uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />
  <uses-permission android:name="android.permission.QUERY_ALL_PACKAGES" />

  <application android:label="P.I">
    <service
      android:name=".PIForegroundService"
      android:foregroundServiceType="microphone|mediaProjection"
      android:exported="false" />

    <service
      android:name=".PIAccessibilityService"
      android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE"
      android:exported="true">
      <intent-filter>
        <action android:name="android.accessibilityservice.AccessibilityService" />
      </intent-filter>
      <meta-data
        android:name="android.accessibilityservice"
        android:resource="@xml/pi_accessibility_config" />
    </service>

    <service
      android:name=".PINotificationListener"
      android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"
      android:exported="true">
      <intent-filter>
        <action android:name="android.service.notification.NotificationListenerService" />
      </intent-filter>
    </service>
  </application>
</manifest>`,
  },
  foreground: {
    label: "PIForegroundService.kt",
    code: `class PIForegroundService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notification = NotificationCompat.Builder(this, "pi_channel")
      .setContentTitle("P.I (Personal Intelligence) is awake for Goutam")
      .setContentText("Listening & watching screen view in background")
      .setSmallIcon(R.drawable.ic_mic)
      .setOngoing(true)
      .build()

    startForeground(101, notification)

    val pm = getSystemService(POWER_SERVICE) as PowerManager
    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "PI::VoiceWakeLock")
    wakeLock?.acquire(60 * 60 * 1000L)

    // Capture screen frame via MediaProjection ImageReader & send with voice to /api/pee/chat
    return START_STICKY
  }

  override fun onDestroy() {
    wakeLock?.release()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?) = null
}`,
  },
  accessibility: {
    label: "PIAccessibilityService.kt",
    code: `class PIAccessibilityService : AccessibilityService() {
  companion object {
    var instance: PIAccessibilityService? = null
  }

  override fun onServiceConnected() {
    instance = this
  }

  fun openAppAndSearch(packageName: String, query: String) {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    launchIntent?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (launchIntent != null) startActivity(launchIntent)
  }

  fun tapNodeByText(targetText: String): Boolean {
    val root = rootInActiveWindow ?: return false
    val nodes = root.findAccessibilityNodeInfosByText(targetText)
    for (node in nodes) {
      if (node.isClickable) {
        return node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
      }
    }
    return false
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {}
  override fun onInterrupt() {}
}`,
  },
  notifications: {
    label: "PINotificationListener.kt",
    code: `class PINotificationListener : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification) {
    val pkg = sbn.packageName ?: return
    val extras = sbn.notification.extras
    val sender = extras.getString(Notification.EXTRA_TITLE)?.trim() ?: return
    val preview = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim() ?: ""

    val appName = when {
      pkg.contains("whatsapp") -> "WhatsApp"
      pkg.contains("messaging") || pkg.contains("mms") -> "Messages"
      pkg.contains("instagram") -> "Instagram"
      pkg.contains("android.gm") -> "Gmail"
      else -> return
    }

    // POST { sender, appName, preview } to https://<YOUR_APP_URL>/api/pee/incoming-message
    // P.I will immediately announce who sent the message in Hindi male voice!
  }
}`,
  },
};

export function AndroidSetupGuide() {
  const [activeCode, setActiveCode] = useState<"manifest" | "foreground" | "accessibility" | "notifications">("manifest");
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(CODE_SNIPPETS[activeCode].code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-2xl font-semibold text-white">
          Android Permissions, Screen Vision & Screen-Off Setup
        </h2>
        <p className="text-sm text-slate-400 max-w-3xl">
          P.I (Personal Intelligence — "P") works right away in your browser for voice chat, screen view, male voice replies, and memory. For full phone-wide screen vision and background control across all apps, Android requires these permissions in a native APK wrapper.
        </p>
      </div>

      <div className="p-4 rounded-2xl bg-[#141A23] border border-amber-500/25 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-sm text-slate-200 leading-relaxed">
          <strong className="font-semibold text-white">Step-by-step honesty check:</strong>{" "}
          Web browsers cannot read other Android apps in the background or stay awake forever when the screen locks. Enable the 5 Android permissions below when installing P.I as an Android app.
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PERMISSIONS_LIST.map((perm, idx) => (
          <div
            key={perm.name}
            className="p-5 rounded-2xl bg-[#141A23] border border-white/8 space-y-2.5"
          >
            <div className="text-xs text-blue-400 font-mono-tabular">
              0{idx + 1}. {perm.androidPermission}
            </div>
            <h3 className="font-display text-base font-semibold text-white">
              {perm.name}
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">{perm.why}</p>
            <p className="text-xs text-slate-400 pt-1">
              <span className="text-slate-200 font-medium">Enable at: </span>
              {perm.howToEnable}
            </p>
            <p className="text-xs text-slate-400">
              <span className="text-slate-200 font-medium">Current web mode: </span>
              {perm.webStatus}
            </p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-[#141A23] border border-white/8 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-white/8">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(["manifest", "foreground", "accessibility", "notifications"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveCode(tab)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeCode === tab
                    ? "bg-blue-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {CODE_SNIPPETS[tab].label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? "Copied" : "Copy Kotlin/XML"}</span>
          </button>
        </div>
        <pre className="p-4 text-xs font-mono-tabular text-slate-300 overflow-x-auto leading-relaxed">
          <code>{CODE_SNIPPETS[activeCode].code}</code>
        </pre>
      </div>
    </div>
  );
}
