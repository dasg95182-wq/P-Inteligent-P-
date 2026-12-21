const GEMINI_API_KEY_STORAGE = "pi_gemini_api_key_v1";

export function getStoredGeminiApiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return (window.localStorage.getItem(GEMINI_API_KEY_STORAGE) || "").trim();
  } catch {
    return "";
  }
}

export function setStoredGeminiApiKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const trimmed = key.trim();
    if (!trimmed) {
      window.localStorage.removeItem(GEMINI_API_KEY_STORAGE);
      return;
    }
    window.localStorage.setItem(GEMINI_API_KEY_STORAGE, trimmed);
  } catch {
    // ignore storage errors
  }
}

export function clearStoredGeminiApiKey(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(GEMINI_API_KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
}

export function getGeminiAuthHeaders(explicitKey?: string): Record<string, string> {
  const key = (explicitKey ?? getStoredGeminiApiKey()).trim();
  if (!key) return {};
  return { "x-gemini-api-key": key };
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 6) return "••••••";
  return `••••••${trimmed.slice(-4)}`;
}

export function isKeyOrQuotaMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("this key is not working") ||
    lower.includes("free limit for today is over") ||
    lower.includes("enter your gemini api key")
  );
}
