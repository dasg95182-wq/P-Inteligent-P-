import { useEffect, useRef, useState } from "react";
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MessageSquareOff,
  MoreVertical,
  Pencil,
  Trash2,
  UserRound,
} from "lucide-react";

interface AccountMenuProps {
  username: string;
  hasApiKey: boolean;
  maskedApiKey: string;
  onUpdateProfile: (payload: {
    username?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateApiKey: (nextKey: string) => Promise<{ ok: boolean; error?: string }>;
  onResetChat: () => Promise<void>;
  onClearMemory: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export function AccountMenu({
  username,
  hasApiKey,
  maskedApiKey,
  onUpdateProfile,
  onUpdateApiKey,
  onResetChat,
  onClearMemory,
  onLogout,
}: AccountMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<
    "profile" | "apiKey" | "clearMemory" | null
  >(null);

  // Edit profile (username & password) modal state
  const [draftUsername, setDraftUsername] = useState(username);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileUpdatedNotice, setProfileUpdatedNotice] = useState(false);

  // API key modal state
  const [draftApiKey, setDraftApiKey] = useState("");
  const [showDraftApiKey, setShowDraftApiKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keyUpdatedNotice, setKeyUpdatedNotice] = useState(false);

  // Action states
  const [clearingChat, setClearingChat] = useState(false);
  const [chatClearedNotice, setChatClearedNotice] = useState(false);
  const [clearingMemory, setClearingMemory] = useState(false);
  const [memoryClearedNotice, setMemoryClearedNotice] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftUsername(username);
  }, [username]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (
        menuContainerRef.current &&
        target &&
        !menuContainerRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!activeModal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !savingKey &&
        !clearingMemory &&
        !savingProfile
      ) {
        setActiveModal(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [activeModal, clearingMemory, savingKey, savingProfile]);

  const handleOpenProfileModal = () => {
    setMenuOpen(false);
    setDraftUsername(username);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmNewPassword("");
    setShowPasswords(false);
    setProfileError(null);
    setActiveModal("profile");
  };

  const handleSaveProfile = async () => {
    const trimmedName = draftUsername.trim();
    const wantsNameChange = trimmedName !== username;
    const wantsPasswordChange = newPassword.length > 0;

    if (!wantsNameChange && !wantsPasswordChange) {
      setProfileError("Change your username or enter a new password.");
      return;
    }
    if (trimmedName.length < 2 || trimmedName.length > 32) {
      setProfileError("Please pick a username between 2 and 32 characters.");
      return;
    }
    if (wantsPasswordChange) {
      if (!currentPassword) {
        setProfileError("Enter your current password to set a new password.");
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setProfileError("New passwords do not match.");
        return;
      }
    }

    setSavingProfile(true);
    setProfileError(null);
    try {
      const res = await onUpdateProfile({
        username: wantsNameChange ? trimmedName : undefined,
        currentPassword: wantsPasswordChange ? currentPassword : undefined,
        newPassword: wantsPasswordChange ? newPassword : undefined,
      });
      if (res.ok) {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmNewPassword("");
        setActiveModal(null);
        setProfileUpdatedNotice(true);
        window.setTimeout(() => setProfileUpdatedNotice(false), 3000);
      } else {
        setProfileError(res.error || "Could not update profile.");
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleOpenApiKeyModal = () => {
    setMenuOpen(false);
    setDraftApiKey("");
    setShowDraftApiKey(false);
    setKeyError(null);
    setKeyUpdatedNotice(false);
    setActiveModal("apiKey");
  };

  const handleSaveApiKey = async () => {
    const trimmed = draftApiKey.trim();
    if (trimmed.length < 10) {
      setKeyError("Please enter a valid Gemini API key.");
      return;
    }
    setSavingKey(true);
    setKeyError(null);
    try {
      const res = await onUpdateApiKey(trimmed);
      if (res.ok) {
        setDraftApiKey("");
        setKeyUpdatedNotice(true);
        setActiveModal(null);
        window.setTimeout(() => setKeyUpdatedNotice(false), 3000);
      } else {
        setKeyError(res.error || "Could not update API key.");
      }
    } finally {
      setSavingKey(false);
    }
  };

  const handleClearChat = async () => {
    if (clearingChat) return;
    setClearingChat(true);
    try {
      await onResetChat();
      setChatClearedNotice(true);
      window.setTimeout(() => {
        setChatClearedNotice(false);
        setMenuOpen(false);
      }, 900);
    } finally {
      setClearingChat(false);
    }
  };

  const handleOpenClearMemoryModal = () => {
    setMenuOpen(false);
    setMemoryClearedNotice(false);
    setActiveModal("clearMemory");
  };

  const handleConfirmClearMemory = async () => {
    setClearingMemory(true);
    try {
      await onClearMemory();
      setActiveModal(null);
      setMemoryClearedNotice(true);
      window.setTimeout(() => setMemoryClearedNotice(false), 3000);
    } finally {
      setClearingMemory(false);
    }
  };

  const handleLogoutClick = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
      setMenuOpen(false);
    }
  };

  return (
    <>
      {/* Top-left 3-dot menu button & dropdown */}
      <div ref={menuContainerRef} className="fixed top-3 left-3 z-30">
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="Open menu"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="Menu"
          className="w-10 h-10 rounded-full bg-[#171717] hover:bg-[#242424] border border-white/12 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
        >
          <MoreVertical className="w-[18px] h-[18px]" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            aria-label="Account menu"
            className="mt-2 w-64 rounded-2xl bg-[#111111] border border-white/12 shadow-2xl overflow-hidden py-1.5"
          >
            <div className="px-3.5 py-2 border-b border-white/8 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                  Account
                </p>
                <p className="text-sm font-medium text-white truncate">
                  {username}
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenProfileModal}
                aria-label="Edit username and password"
                title="Edit username & password"
                className="w-8 h-8 rounded-full bg-white/6 hover:bg-white/14 border border-white/10 text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="py-1">
              <button
                type="button"
                role="menuitem"
                onClick={handleOpenApiKeyModal}
                className="w-full px-3.5 py-2.5 text-left hover:bg-white/6 flex items-center gap-3 cursor-pointer transition-colors"
              >
                <KeyRound className="w-4 h-4 text-[#10b981] shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-zinc-100">
                    Gemini API Key
                  </p>
                  <p className="text-[11px] text-zinc-400 font-mono-tabular truncate">
                    {keyUpdatedNotice
                      ? `Updated (${maskedApiKey})`
                      : hasApiKey && maskedApiKey
                        ? maskedApiKey
                        : "Add your key"}
                  </p>
                </div>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={clearingChat}
                onClick={() => void handleClearChat()}
                className="w-full px-3.5 py-2.5 text-left hover:bg-white/6 flex items-center gap-3 cursor-pointer transition-colors disabled:opacity-50"
              >
                {chatClearedNotice ? (
                  <Check className="w-4 h-4 text-[#10b981] shrink-0" />
                ) : (
                  <MessageSquareOff className="w-4 h-4 text-zinc-300 shrink-0" />
                )}
                <span className="text-sm font-medium text-zinc-100">
                  {chatClearedNotice
                    ? "Chat cleared"
                    : clearingChat
                      ? "Clearing chat..."
                      : "Clear chat"}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={handleOpenClearMemoryModal}
                className="w-full px-3.5 py-2.5 text-left hover:bg-rose-500/10 flex items-center gap-3 cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="text-sm font-medium text-rose-200">
                  Clear my memory
                </span>
              </button>
            </div>

            <div className="pt-1 border-t border-white/8">
              <button
                type="button"
                role="menuitem"
                disabled={loggingOut}
                onClick={() => void handleLogoutClick()}
                className="w-full px-3.5 py-2.5 text-left hover:bg-white/6 flex items-center gap-3 cursor-pointer transition-colors disabled:opacity-50"
              >
                <LogOut className="w-4 h-4 text-zinc-300 shrink-0" />
                <span className="text-sm font-medium text-zinc-100">
                  {loggingOut ? "Logging out..." : "Log out"}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Subtle status notice after profile update, API key update, or memory clear */}
      {(profileUpdatedNotice || keyUpdatedNotice || memoryClearedNotice) && (
        <div
          role="status"
          className="fixed top-3 left-16 z-30 px-3.5 py-2 rounded-full bg-[#111111] border border-emerald-500/35 text-xs font-medium text-emerald-300 shadow-lg"
        >
          {profileUpdatedNotice
            ? `Profile updated (${username})`
            : keyUpdatedNotice
              ? "Gemini API key updated"
              : "Your memory has been cleared"}
        </div>
      )}

      {/* Edit Username & Password Modal */}
      {activeModal === "profile" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-profile-modal-title"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-[24px] bg-[#111111] border border-white/12 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
                <UserRound className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="edit-profile-modal-title"
                  className="font-display text-base font-semibold text-white"
                >
                  Edit Account
                </h2>
                <p className="text-xs text-zinc-400 truncate">
                  Change your User ID or password
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="edit-username-input"
                  className="text-xs font-medium text-zinc-300"
                >
                  User ID (Name)
                </label>
                <input
                  id="edit-username-input"
                  type="text"
                  value={draftUsername}
                  onChange={(e) => {
                    setDraftUsername(e.target.value);
                    if (profileError) setProfileError(null);
                  }}
                  placeholder="Enter new username"
                  autoComplete="username"
                  maxLength={32}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-[#1a1a1a] border border-white/12 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#10b981]"
                />
              </div>

              <div className="pt-2 border-t border-white/8 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-400">
                    Change password (optional)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPasswords((prev) => !prev)}
                    className="text-[11px] text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {showPasswords ? (
                      <>
                        <EyeOff className="w-3 h-3" />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3 h-3" />
                        <span>Show</span>
                      </>
                    )}
                  </button>
                </div>

                <input
                  type={showPasswords ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    if (profileError) setProfileError(null);
                  }}
                  placeholder="Current password"
                  aria-label="Current password"
                  autoComplete="current-password"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-[#1a1a1a] border border-white/12 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#10b981]"
                />

                <input
                  type={showPasswords ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (profileError) setProfileError(null);
                  }}
                  placeholder="New password"
                  aria-label="New password"
                  autoComplete="new-password"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-[#1a1a1a] border border-white/12 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#10b981]"
                />

                {newPassword.length > 0 && (
                  <input
                    type={showPasswords ? "text" : "password"}
                    value={confirmNewPassword}
                    onChange={(e) => {
                      setConfirmNewPassword(e.target.value);
                      if (profileError) setProfileError(null);
                    }}
                    placeholder="Confirm new password"
                    aria-label="Confirm new password"
                    autoComplete="new-password"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-[#1a1a1a] border border-white/12 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#10b981]"
                  />
                )}
              </div>

              {profileError && (
                <p role="alert" className="text-xs text-rose-300">
                  {profileError}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={savingProfile}
                onClick={() => setActiveModal(null)}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-full bg-[#1c1c1e] hover:bg-[#27272a] border border-white/12 text-sm font-medium text-zinc-200 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingProfile}
                onClick={() => void handleSaveProfile()}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-full bg-[#10b981] hover:bg-[#34d399] text-sm font-semibold text-black cursor-pointer disabled:opacity-60"
              >
                {savingProfile ? "Saving..." : "Save changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gemini API Key Modal */}
      {activeModal === "apiKey" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="api-key-modal-title"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-[24px] bg-[#111111] border border-white/12 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="api-key-modal-title"
                  className="font-display text-base font-semibold text-white"
                >
                  Gemini API Key
                </h2>
                <p className="text-xs text-zinc-400 font-mono-tabular truncate">
                  {hasApiKey && maskedApiKey
                    ? `Current: ${maskedApiKey}`
                    : "No key saved"}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="relative">
                <input
                  type={showDraftApiKey ? "text" : "password"}
                  value={draftApiKey}
                  onChange={(e) => {
                    setDraftApiKey(e.target.value);
                    if (keyError) setKeyError(null);
                  }}
                  placeholder="Enter your new Gemini API key"
                  aria-label="Enter your new Gemini API key"
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-2xl bg-[#1a1a1a] border border-white/12 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#10b981]"
                />
                <button
                  type="button"
                  onClick={() => setShowDraftApiKey((prev) => !prev)}
                  aria-label={showDraftApiKey ? "Hide API key" : "Show API key"}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  {showDraftApiKey ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>

              <p className="text-xs text-zinc-400 leading-relaxed">
                Get a free key from{" "}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-[#10b981] hover:text-[#34d399] underline underline-offset-2"
                >
                  <span>Google AI Studio</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
                . Your key is stored encrypted and used only for your account.
              </p>

              {keyError && (
                <p role="alert" className="text-xs text-rose-300">
                  {keyError}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={savingKey}
                onClick={() => setActiveModal(null)}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-full bg-[#1c1c1e] hover:bg-[#27272a] border border-white/12 text-sm font-medium text-zinc-200 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingKey}
                onClick={() => void handleSaveApiKey()}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-full bg-[#10b981] hover:bg-[#34d399] text-sm font-semibold text-black cursor-pointer disabled:opacity-60"
              >
                {savingKey ? "Saving..." : "Save key"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear My Memory Confirmation Modal */}
      {activeModal === "clearMemory" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-memory-modal-title"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-[24px] bg-[#111111] border border-white/12 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <h2
                id="clear-memory-modal-title"
                className="font-display text-base font-semibold text-white"
              >
                Clear my memory
              </h2>
            </div>

            <p className="text-sm text-zinc-300 leading-relaxed">
              Delete all of <strong className="text-white">{username}</strong>
              &apos;s saved memories, chat history, actions, photo, and custom
              rules? Other accounts are not affected.
            </p>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={clearingMemory}
                onClick={() => setActiveModal(null)}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-full bg-[#1c1c1e] hover:bg-[#27272a] border border-white/12 text-sm font-medium text-zinc-200 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingMemory}
                onClick={() => void handleConfirmClearMemory()}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {clearingMemory ? "Clearing..." : "Confirm clear"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
