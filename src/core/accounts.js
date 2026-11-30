/**
 * Veltrion OS — accounts, passwords and recovery.
 *
 * Passwords never leave the device: we keep a PBKDF2-SHA256 verifier and a
 * per-account salt. The recovery key is a second, independent secret that can
 * re-claim the profile after site data has been wiped, which is the one thing
 * a browser-only OS genuinely needs.
 */
import { encodeBase64, decodeBase64, getAccount, saveAccount, writeBeacon, readBeacon, getSettings } from "./store.js";

const ITERATIONS = 160_000;
export const USERNAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,23}$/;

const encoder = new TextEncoder();

async function pbkdf2(secret, saltBytes, iterations = ITERATIONS) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret.normalize("NFKC")), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations },
    key,
    256,
  );
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomBytes(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRecoveryKey() {
  const bytes = randomBytes(15);
  const chars = [...bytes].map((b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]);
  return ["VELT", ...Array.from({ length: 3 }, () => chars.splice(0, 5).join(""))].join("-");
}

export function normalizeRecoveryKey(input) {
  const cleaned = String(input || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (cleaned.length !== 19) return null;
  return `VELT-${cleaned.slice(4, 9)}-${cleaned.slice(9, 14)}-${cleaned.slice(14, 19)}`;
}

export function passwordStrength(password) {
  if (!password) return { score: 0, label: "empty", hint: "Add a password" };
  let score = 0;
  if (password.length >= 6) score++;
  if (password.length >= 10) score++;
  if (password.length >= 14) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^a-zA-Z0-9]/.test(password)) score++;
  const labels = ["very weak", "weak", "fair", "good", "strong", "fortress", "fortress"];
  const hints = [
    "Use at least 6 characters",
    "Longer passphrases are much stronger",
    "Mix in numbers",
    "Add capitals",
    "Add a symbol",
    "Excellent — this will take aeons to guess",
    "Excellent — this will take aeons to guess",
  ];
  return { score: Math.min(score, 6), label: labels[Math.min(score, 6)], hint: hints[Math.min(score, 6)] };
}

export function validateUsername(username) {
  if (!username) return "Pick a username";
  if (!USERNAME_RE.test(username)) {
    return "2–24 characters: letters, numbers, dot, dash or underscore";
  }
  const reserved = ["root", "admin", "system", "veltrion", "guest", "null"];
  if (reserved.includes(username.toLowerCase())) return "That name is reserved by the system";
  return null;
}

/**
 * Create the local account. Returns the recovery key exactly once — the caller
 * must show it to the user, we only keep its hash.
 */
export async function createAccount({ username, displayName, password, avatar, lockOnBoot = true, recoveryKey }) {
  const salt = randomBytes(16);
  const key = recoveryKey || generateRecoveryKey();
  const [verifier, recoveryHash] = await Promise.all([
    pbkdf2(password || "", salt),
    pbkdf2(key, salt),
  ]);

  const account = {
    version: 1,
    username,
    displayName: displayName || username,
    avatar,
    salt: encodeBase64(salt),
    verifier,
    iterations: ITERATIONS,
    recovery: { hash: recoveryHash, createdAt: Date.now() },
    lockOnBoot,
    createdAt: Date.now(),
  };

  saveAccount(account);
  await writeBeacon(account);
  return { account, recoveryKey: key };
}

export async function verifyPassword(password, account = getAccount()) {
  if (!account) return false;
  if (!account.verifier) return !password;
  const attempt = await pbkdf2(password || "", decodeBase64(account.salt), account.iterations || ITERATIONS);
  return timingSafeEqual(attempt, account.verifier);
}

export async function changePassword(currentPassword, nextPassword) {
  const account = getAccount();
  if (!account) throw new Error("No account on this device");
  if (!(await verifyPassword(currentPassword, account))) throw new Error("Current password is incorrect");
  const salt = decodeBase64(account.salt);
  const verifier = await pbkdf2(nextPassword, salt, account.iterations || ITERATIONS);
  const updated = { ...account, salt: encodeBase64(salt), verifier, updatedAt: Date.now() };
  saveAccount(updated);
  await writeBeacon(updated);
  return updated;
}

export async function verifyRecoveryKey(key) {
  const account = getAccount();
  const normalized = normalizeRecoveryKey(key);
  if (!normalized) return { ok: false, reason: "That key does not look right (VELT-XXXXX-XXXXX-XXXXX)" };

  if (account?.recovery?.hash) {
    const attempt = await pbkdf2(normalized, decodeBase64(account.salt), account.iterations || ITERATIONS);
    if (timingSafeEqual(attempt, account.recovery.hash)) return { ok: true, account };
    return { ok: false, reason: "Key does not match this Veltrion profile" };
  }

  // Profile was wiped: fall back to the long-lived cookie beacon, which keeps
  // the (non-secret) salt and the first 16 hex chars of the key verifier.
  const beacon = readBeacon();
  if (beacon?.r && beacon?.s) {
    try {
      const attempt = await pbkdf2(normalized, decodeBase64(beacon.s), ITERATIONS);
      if (timingSafeEqual(attempt.slice(0, 16), beacon.r)) return { ok: true, beacon };
    } catch {
      /* fall through to the generic failure below */
    }
  }
  return { ok: false, reason: "No profile on this device recognises that key" };
}

/** Rebuild a profile after its local storage was cleared. */
export async function reclaimProfile(recoveryKey, { password, username, displayName, avatar }) {
  const result = await verifyRecoveryKey(recoveryKey);
  if (!result.ok) throw new Error(result.reason);
  const salt = randomBytes(16);
  const normalized = normalizeRecoveryKey(recoveryKey);
  const account = {
    version: 1,
    username: username || result.account?.username || result.beacon?.u || "traveller",
    displayName: displayName || result.account?.displayName || result.beacon?.n || username || "Traveller",
    avatar: avatar || result.account?.avatar || { glyph: result.beacon?.g || "V", hue: result.beacon?.h || 280 },
    salt: encodeBase64(salt),
    verifier: await pbkdf2(password || "", salt),
    iterations: ITERATIONS,
    recovery: {
      hash: await pbkdf2(normalized, salt),
      createdAt: Date.now(),
      reclaimed: true,
    },
    lockOnBoot: true,
    createdAt: result.account?.createdAt || Date.now(),
    reclaimedAt: Date.now(),
  };
  saveAccount(account);
  await writeBeacon(account);
  return account;
}

export async function regenerateRecoveryKey(password) {
  const account = getAccount();
  if (!account) throw new Error("No account on this device");
  if (!(await verifyPassword(password, account))) throw new Error("Password is incorrect");
  const key = generateRecoveryKey();
  const hash = await pbkdf2(key, decodeBase64(account.salt), account.iterations || ITERATIONS);
  const updated = { ...account, recovery: { hash, createdAt: Date.now() } };
  saveAccount(updated);
  await writeBeacon(updated);
  return key;
}

export function recoveryKeyShownOnSetup() {
  const key = localStorage.getItem("veltrion.recovery.once");
  return key || null;
}

export function dismissSetupRecoveryKey() {
  localStorage.removeItem("veltrion.recovery.once");
}

function timingSafeEqual(a = "", b = "") {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ------------------------------------------------------------- avatars --- */
export const AVATAR_GLYPHS = ["V", "N", "Λ", "Ω", "◈", "✧", "⬢", "✶", "⟁", "◐", "⌬", "꩜"];

export function randomAvatar() {
  return {
    glyph: AVATAR_GLYPHS[Math.floor(Math.random() * AVATAR_GLYPHS.length)],
    hue: Math.floor(Math.random() * 360),
  };
}

export function applyFirstRunDefaults() {
  const settings = getSettings();
  if (!settings.firstRunDone) {
    localStorage.setItem("veltrion.settings.v1", JSON.stringify({ ...settings, installedAt: Date.now() }));
  }
}
