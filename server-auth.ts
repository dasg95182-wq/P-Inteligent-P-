import crypto from "crypto";
import fs from "fs";
import path from "path";
import type express from "express";

export interface EncryptedSecret {
  iv: string;
  tag: string;
  ciphertext: string;
  last4: string;
}

export interface AuthUserRecord {
  id: string;
  username: string;
  usernameLower: string;
  passwordSalt: string;
  passwordHash: string;
  encryptedApiKey?: EncryptedSecret | null;
  createdAt: string;
}

export interface AuthUserPublic {
  id: string;
  username: string;
  hasApiKey: boolean;
  maskedApiKey: string;
}

interface AuthUsersFile {
  legacyClaimed: boolean;
  users: AuthUserRecord[];
}

interface SessionRecord {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

interface AuthSessionsFile {
  sessions: SessionRecord[];
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUserPublic;
      authToken?: string;
    }
  }
}

export const DATA_DIR = path.resolve(process.cwd(), "data");
export const USERS_DIR = path.join(DATA_DIR, "users");
export const LEGACY_STORE_PATH = path.join(DATA_DIR, "pee-store.json");
const LEGACY_CLAIMED_PATH = path.join(DATA_DIR, "pee-store.claimed.bak");
const AUTH_USERS_PATH = path.join(DATA_DIR, "auth-users.json");
const AUTH_SESSIONS_PATH = path.join(DATA_DIR, "auth-sessions.json");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS: crypto.ScryptOptions = { N: 16384, r: 8, p: 1 };

// Master key for AES-256-GCM encryption of per-user Gemini API keys at rest.
// Configure API_KEY_ENCRYPTION_SECRET in server env so encrypted keys persist across restarts.
const EPHEMERAL_MASTER_KEY = crypto.randomBytes(32);
let warnedMissingEncryptionSecret = false;

function getMasterEncryptionKey(): Buffer {
  const configured = (process.env.API_KEY_ENCRYPTION_SECRET || "").trim();
  if (configured) {
    return crypto.createHash("sha256").update(configured).digest();
  }
  if (!warnedMissingEncryptionSecret) {
    warnedMissingEncryptionSecret = true;
    console.warn(
      "API_KEY_ENCRYPTION_SECRET is not set; using an in-memory encryption key for this session. Set API_KEY_ENCRYPTION_SECRET in your server environment so saved user API keys remain readable after server restarts."
    );
  }
  return EPHEMERAL_MASTER_KEY;
}

function deriveUserEncryptionKey(userId: string): Buffer {
  return crypto
    .createHash("sha256")
    .update(getMasterEncryptionKey())
    .update(":")
    .update(userId)
    .digest();
}

export function formatMaskedApiKey(last4: string): string {
  const clean = (last4 || "").trim().slice(-4);
  if (!clean) return "";
  return `••••••••${clean}`;
}

export function encryptUserApiKey(userId: string, apiKey: string): EncryptedSecret {
  const trimmed = apiKey.trim();
  const key = deriveUserEncryptionKey(userId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
    last4: trimmed.slice(-4),
  };
}

export function decryptUserApiKey(userId: string, secret: EncryptedSecret | null | undefined): string {
  if (!secret || !secret.iv || !secret.tag || !secret.ciphertext) return "";
  try {
    const key = deriveUserEncryptionKey(userId);
    const iv = Buffer.from(secret.iv, "base64");
    const tag = Buffer.from(secret.tag, "base64");
    const ciphertext = Buffer.from(secret.ciphertext, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8").trim();
  } catch {
    return "";
  }
}

function toPublicUser(user: AuthUserRecord): AuthUserPublic {
  const hasEncrypted = Boolean(
    user.encryptedApiKey &&
      user.encryptedApiKey.iv &&
      user.encryptedApiKey.tag &&
      user.encryptedApiKey.ciphertext
  );
  const last4 = hasEncrypted ? user.encryptedApiKey?.last4 || "" : "";
  return {
    id: user.id,
    username: user.username,
    hasApiKey: hasEncrypted,
    maskedApiKey: hasEncrypted ? formatMaskedApiKey(last4) : "",
  };
}

let authMutex: Promise<void> = Promise.resolve();
let usersCache: AuthUsersFile | null = null;
let sessionsCache: AuthSessionsFile | null = null;

function withAuthLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = authMutex.then(fn, fn);
  authMutex = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function ensureDataDirsSync(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(USERS_DIR)) {
    fs.mkdirSync(USERS_DIR, { recursive: true });
  }
}

function writeJsonAtomicSync(filePath: string, data: unknown): void {
  ensureDataDirsSync();
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: "utf-8", mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function readUsersFile(): AuthUsersFile {
  if (usersCache) {
    return {
      legacyClaimed: usersCache.legacyClaimed,
      users: [...usersCache.users],
    };
  }
  ensureDataDirsSync();
  if (!fs.existsSync(AUTH_USERS_PATH)) {
    const initial: AuthUsersFile = { legacyClaimed: false, users: [] };
    usersCache = initial;
    return { legacyClaimed: false, users: [] };
  }
  try {
    const raw = fs.readFileSync(AUTH_USERS_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<AuthUsersFile>;
    const normalized: AuthUsersFile = {
      legacyClaimed: Boolean(parsed.legacyClaimed),
      users: Array.isArray(parsed.users)
        ? parsed.users.filter(
            (u): u is AuthUserRecord =>
              Boolean(
                u &&
                  typeof u.id === "string" &&
                  UUID_REGEX.test(u.id) &&
                  typeof u.username === "string" &&
                  typeof u.usernameLower === "string" &&
                  typeof u.passwordSalt === "string" &&
                  typeof u.passwordHash === "string"
              )
          )
        : [],
    };
    usersCache = normalized;
    return { legacyClaimed: normalized.legacyClaimed, users: [...normalized.users] };
  } catch {
    const fallback: AuthUsersFile = { legacyClaimed: false, users: [] };
    usersCache = fallback;
    return { legacyClaimed: false, users: [] };
  }
}

function writeUsersFile(file: AuthUsersFile): void {
  usersCache = {
    legacyClaimed: file.legacyClaimed,
    users: [...file.users],
  };
  writeJsonAtomicSync(AUTH_USERS_PATH, usersCache);
}

function readSessionsFile(): AuthSessionsFile {
  if (sessionsCache) {
    const now = Date.now();
    const active = sessionsCache.sessions.filter(
      (s) => Number.isFinite(Date.parse(s.expiresAt)) && Date.parse(s.expiresAt) > now
    );
    return { sessions: active };
  }
  ensureDataDirsSync();
  if (!fs.existsSync(AUTH_SESSIONS_PATH)) {
    const initial: AuthSessionsFile = { sessions: [] };
    sessionsCache = initial;
    return { sessions: [] };
  }
  try {
    const raw = fs.readFileSync(AUTH_SESSIONS_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<AuthSessionsFile>;
    const now = Date.now();
    const active = Array.isArray(parsed.sessions)
      ? parsed.sessions.filter(
          (s): s is SessionRecord =>
            Boolean(
              s &&
                typeof s.tokenHash === "string" &&
                typeof s.userId === "string" &&
                UUID_REGEX.test(s.userId) &&
                typeof s.expiresAt === "string" &&
                Number.isFinite(Date.parse(s.expiresAt)) &&
                Date.parse(s.expiresAt) > now
            )
        )
      : [];
    sessionsCache = { sessions: active };
    return { sessions: [...active] };
  } catch {
    sessionsCache = { sessions: [] };
    return { sessions: [] };
  }
}

function writeSessionsFile(file: AuthSessionsFile): void {
  sessionsCache = { sessions: [...file.sessions] };
  writeJsonAtomicSync(AUTH_SESSIONS_PATH, sessionsCache);
}

export function resolveUserStorePath(userId: string): string {
  if (!userId || !UUID_REGEX.test(userId)) {
    throw new Error("Invalid user id");
  }
  ensureDataDirsSync();
  const baseDir = path.resolve(USERS_DIR);
  const resolved = path.resolve(baseDir, `${userId}.json`);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error("Invalid user storage path");
  }
  return resolved;
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function scryptAsync(password: string, saltHex: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, saltHex, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

async function hashPassword(password: string): Promise<{ salt: string; hash: string }> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, salt);
  return { salt, hash: derived.toString("hex") };
}

async function verifyPassword(password: string, saltHex: string, expectedHashHex: string): Promise<boolean> {
  try {
    const derived = await scryptAsync(password, saltHex);
    const expected = Buffer.from(expectedHashHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function getAuthBootstrapStatus(): {
  hasUsers: boolean;
  legacyMemoryAvailable: boolean;
} {
  const usersFile = readUsersFile();
  const hasUsers = usersFile.users.length > 0;
  let legacyMemoryAvailable = false;
  if (!hasUsers && !usersFile.legacyClaimed && fs.existsSync(LEGACY_STORE_PATH)) {
    try {
      const raw = fs.readFileSync(LEGACY_STORE_PATH, "utf-8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const hasMemories = Array.isArray(parsed.memories) && parsed.memories.length > 0;
      const hasMessages = Array.isArray(parsed.messages) && parsed.messages.length > 0;
      const hasActions = Array.isArray(parsed.actionLogs) && parsed.actionLogs.length > 0;
      const hasRules = Array.isArray(parsed.customCricketRules) && parsed.customCricketRules.length > 0;
      const hasPhoto = Boolean(parsed.userPhoto);
      legacyMemoryAvailable = hasMemories || hasMessages || hasActions || hasRules || hasPhoto;
    } catch {
      legacyMemoryAvailable = false;
    }
  }
  return { hasUsers, legacyMemoryAvailable };
}

export function readLegacyRawStoreForClaim(): unknown | null {
  if (!fs.existsSync(LEGACY_STORE_PATH)) return null;
  try {
    const raw = fs.readFileSync(LEGACY_STORE_PATH, "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function markLegacyStoreClaimed(): void {
  if (fs.existsSync(LEGACY_STORE_PATH)) {
    fs.renameSync(LEGACY_STORE_PATH, LEGACY_CLAIMED_PATH);
  }
}

export function extractBearerToken(req: express.Request): string {
  const authHeader = req.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return "";
  return authHeader.slice(7).trim();
}

export function verifySessionToken(token: string): AuthUserPublic | null {
  if (!token || token.length < 32 || token.length > 256) return null;
  const tokenHash = hashToken(token);
  const sessionsFile = readSessionsFile();
  const session = sessionsFile.sessions.find((s) => s.tokenHash === tokenHash);
  if (!session) return null;
  const usersFile = readUsersFile();
  const user = usersFile.users.find((u) => u.id === session.userId);
  if (!user) return null;
  return toPublicUser(user);
}

export function getUserGeminiKey(userId: string): string {
  if (!userId || !UUID_REGEX.test(userId)) return "";
  const usersFile = readUsersFile();
  const user = usersFile.users.find((u) => u.id === userId);
  if (!user) return "";
  return decryptUserApiKey(user.id, user.encryptedApiKey);
}

export async function updateUserGeminiApiKey(
  userId: string,
  rawApiKey: unknown
): Promise<
  | { ok: true; user: AuthUserPublic }
  | { ok: false; status: number; error: string }
> {
  const trimmed = typeof rawApiKey === "string" ? rawApiKey.trim() : "";
  if (!trimmed || trimmed.length < 10 || trimmed.length > 256) {
    return {
      ok: false,
      status: 400,
      error: "Please enter a valid Gemini API key.",
    };
  }
  return withAuthLock(async () => {
    const usersFile = readUsersFile();
    const idx = usersFile.users.findIndex((u) => u.id === userId);
    if (idx === -1) {
      return { ok: false, status: 404, error: "Account not found." };
    }
    const updated: AuthUserRecord = {
      ...usersFile.users[idx],
      encryptedApiKey: encryptUserApiKey(userId, trimmed),
    };
    usersFile.users[idx] = updated;
    writeUsersFile(usersFile);
    return { ok: true, user: toPublicUser(updated) };
  });
}

export async function updateUserProfile(
  userId: string,
  params: {
    rawUsername?: unknown;
    rawCurrentPassword?: unknown;
    rawNewPassword?: unknown;
  }
): Promise<
  | { ok: true; user: AuthUserPublic }
  | { ok: false; status: number; error: string }
> {
  const hasUsernameInput = typeof params.rawUsername === "string" && params.rawUsername.trim().length > 0;
  const nextUsername = hasUsernameInput ? normalizeUsername(params.rawUsername) : "";
  if (hasUsernameInput && (nextUsername.length < 2 || nextUsername.length > 32)) {
    return {
      ok: false,
      status: 400,
      error: "Please pick a username between 2 and 32 characters.",
    };
  }

  const newPassword = typeof params.rawNewPassword === "string" ? params.rawNewPassword : "";
  const wantsPasswordChange = newPassword.length > 0;
  const currentPassword =
    typeof params.rawCurrentPassword === "string" ? params.rawCurrentPassword : "";

  if (wantsPasswordChange) {
    if (newPassword.length > 256) {
      return {
        ok: false,
        status: 400,
        error: "Password is too long (maximum 256 characters).",
      };
    }
    if (!currentPassword) {
      return {
        ok: false,
        status: 400,
        error: "Please enter your current password to set a new password.",
      };
    }
  }

  if (!hasUsernameInput && !wantsPasswordChange) {
    return {
      ok: false,
      status: 400,
      error: "Please enter a new username or password to update.",
    };
  }

  return withAuthLock(async () => {
    const usersFile = readUsersFile();
    const idx = usersFile.users.findIndex((u) => u.id === userId);
    if (idx === -1) {
      return { ok: false, status: 404, error: "Account not found." };
    }
    const existing = usersFile.users[idx];

    let updatedUsername = existing.username;
    let updatedUsernameLower = existing.usernameLower;
    if (hasUsernameInput) {
      const candidateLower = nextUsername.toLowerCase();
      const takenByOther = usersFile.users.some(
        (u) => u.id !== userId && u.usernameLower === candidateLower
      );
      if (takenByOther) {
        return {
          ok: false,
          status: 409,
          error: "That username is already taken. Please pick another one.",
        };
      }
      updatedUsername = nextUsername;
      updatedUsernameLower = candidateLower;
    }

    let updatedSalt = existing.passwordSalt;
    let updatedHash = existing.passwordHash;
    if (wantsPasswordChange) {
      const validCurrent = await verifyPassword(
        currentPassword,
        existing.passwordSalt,
        existing.passwordHash
      );
      if (!validCurrent) {
        return {
          ok: false,
          status: 401,
          error: "Current password is incorrect.",
        };
      }
      const nextCreds = await hashPassword(newPassword);
      updatedSalt = nextCreds.salt;
      updatedHash = nextCreds.hash;
    }

    const updated: AuthUserRecord = {
      ...existing,
      username: updatedUsername,
      usernameLower: updatedUsernameLower,
      passwordSalt: updatedSalt,
      passwordHash: updatedHash,
    };
    usersFile.users[idx] = updated;
    writeUsersFile(usersFile);
    return { ok: true, user: toPublicUser(updated) };
  });
}

export function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const token = extractBearerToken(req);
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: "Please log in to continue." });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

export function normalizeUsername(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u001F\u007F]/g, "").trim();
}

export async function registerUserAccount(params: {
  rawUsername: unknown;
  rawPassword: unknown;
  rawApiKey: unknown;
  claimLegacyMemory: boolean;
  onAttachUserStore: (userId: string, legacyRaw: unknown | null) => void;
}): Promise<
  | {
      ok: true;
      token: string;
      user: AuthUserPublic;
      claimedLegacyMemory: boolean;
    }
  | { ok: false; status: number; error: string }
> {
  const username = normalizeUsername(params.rawUsername);
  if (username.length < 2 || username.length > 32) {
    return {
      ok: false,
      status: 400,
      error: "Please pick a username between 2 and 32 characters.",
    };
  }
  if (typeof params.rawPassword !== "string" || params.rawPassword.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "Please enter a password.",
    };
  }
  if (params.rawPassword.length > 256) {
    return {
      ok: false,
      status: 400,
      error: "Password is too long (maximum 256 characters).",
    };
  }
  const apiKey = typeof params.rawApiKey === "string" ? params.rawApiKey.trim() : "";
  if (!apiKey || apiKey.length < 10 || apiKey.length > 256) {
    return {
      ok: false,
      status: 400,
      error: "Please enter your Gemini API key.",
    };
  }

  const password = params.rawPassword;
  return withAuthLock(async () => {
    const usersFile = readUsersFile();
    const usernameLower = username.toLowerCase();
    const exists = usersFile.users.some((u) => u.usernameLower === usernameLower);
    if (exists) {
      return {
        ok: false,
        status: 409,
        error: "That username is already taken. Please pick another one.",
      };
    }

    const { salt, hash } = await hashPassword(password);
    const userId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const canClaimLegacy =
      params.claimLegacyMemory &&
      usersFile.users.length === 0 &&
      !usersFile.legacyClaimed &&
      getAuthBootstrapStatus().legacyMemoryAvailable;

    let claimedLegacyMemory = false;
    let legacyRaw: unknown | null = null;
    if (canClaimLegacy) {
      legacyRaw = readLegacyRawStoreForClaim();
      if (legacyRaw) {
        claimedLegacyMemory = true;
      }
    }

    // Create strictly isolated per-user storage file BEFORE committing user/session
    params.onAttachUserStore(userId, claimedLegacyMemory ? legacyRaw : null);

    if (claimedLegacyMemory) {
      markLegacyStoreClaimed();
      usersFile.legacyClaimed = true;
    }

    const newUser: AuthUserRecord = {
      id: userId,
      username,
      usernameLower,
      passwordSalt: salt,
      passwordHash: hash,
      encryptedApiKey: encryptUserApiKey(userId, apiKey),
      createdAt: nowIso,
    };
    usersFile.users.push(newUser);
    writeUsersFile(usersFile);

    const token = crypto.randomBytes(32).toString("hex");
    const sessionsFile = readSessionsFile();
    sessionsFile.sessions.push({
      tokenHash: hashToken(token),
      userId,
      createdAt: nowIso,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    });
    writeSessionsFile(sessionsFile);

    return {
      ok: true,
      token,
      user: toPublicUser(newUser),
      claimedLegacyMemory,
    };
  });
}

export async function loginUserAccount(params: {
  rawUsername: unknown;
  rawPassword: unknown;
}): Promise<
  | { ok: true; token: string; user: AuthUserPublic }
  | { ok: false; status: number; error: string }
> {
  const username = normalizeUsername(params.rawUsername);
  if (!username || typeof params.rawPassword !== "string" || params.rawPassword.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "Please enter both your username and password.",
    };
  }
  if (params.rawPassword.length > 256) {
    return {
      ok: false,
      status: 401,
      error: "Invalid username or password.",
    };
  }

  const password = params.rawPassword;
  return withAuthLock(async () => {
    const usersFile = readUsersFile();
    const user = usersFile.users.find((u) => u.usernameLower === username.toLowerCase());
    if (!user) {
      // Constant-ish work so account existence is harder to time
      await hashPassword(password);
      return {
        ok: false,
        status: 401,
        error: "Invalid username or password.",
      };
    }

    const match = await verifyPassword(password, user.passwordSalt, user.passwordHash);
    if (!match) {
      return {
        ok: false,
        status: 401,
        error: "Invalid username or password.",
      };
    }

    const token = crypto.randomBytes(32).toString("hex");
    const nowIso = new Date().toISOString();
    const sessionsFile = readSessionsFile();
    sessionsFile.sessions.push({
      tokenHash: hashToken(token),
      userId: user.id,
      createdAt: nowIso,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    });
    // Keep session file bounded per user (max 15 active sessions)
    const userSessions = sessionsFile.sessions.filter((s) => s.userId === user.id);
    if (userSessions.length > 15) {
      const drop = new Set(userSessions.slice(0, userSessions.length - 15).map((s) => s.tokenHash));
      sessionsFile.sessions = sessionsFile.sessions.filter((s) => !drop.has(s.tokenHash));
    }
    writeSessionsFile(sessionsFile);

    return {
      ok: true,
      token,
      user: toPublicUser(user),
    };
  });
}

export async function logoutSessionToken(token: string): Promise<void> {
  if (!token) return;
  await withAuthLock(async () => {
    const tokenHash = hashToken(token);
    const sessionsFile = readSessionsFile();
    const next = sessionsFile.sessions.filter((s) => s.tokenHash !== tokenHash);
    if (next.length !== sessionsFile.sessions.length) {
      writeSessionsFile({ sessions: next });
    }
  });
}

// Lightweight sliding-window rate limiter for auth endpoints
const authRateMap = new Map<string, { count: number; windowStart: number }>();

export function checkAuthRateLimit(ip: string, limit = 25, windowMs = 60_000): boolean {
  const key = ip || "unknown";
  const now = Date.now();
  const entry = authRateMap.get(key);
  if (!entry || now - entry.windowStart > windowMs) {
    if (authRateMap.size >= 500) {
      const oldest = authRateMap.keys().next().value;
      if (oldest !== undefined) authRateMap.delete(oldest);
    }
    authRateMap.set(key, { count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= limit) {
    return false;
  }
  entry.count += 1;
  return true;
}
