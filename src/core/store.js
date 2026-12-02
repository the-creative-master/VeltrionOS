/**
 * Veltrion OS — persistence layer.
 *
 *  • localStorage  : settings + account record (tiny, synchronous, boot-critical)
 *  • IndexedDB     : the virtual filesystem and installed app records
 *
 * The service worker reads the same IndexedDB database, which is how imported
 * apps get their own files served at /appfs/<id>/…
 */

const SETTINGS_KEY = "veltrion.settings.v1";
const ACCOUNT_KEY = "veltrion.account.v1";
const SESSION_KEY = "veltrion.session.v1";

export const DEFAULT_SETTINGS = {
  theme: "violet",
  wallpaper: "aurora",
  wallpaperMotion: true,
  accentBoost: 1,
  fontScale: 1,
  reduceMotion: false,
  nightLight: false,
  dnd: false,
  sounds: true,
  transparency: true,
  lockOnBoot: true,
  showSeconds: false,
  use24h: true,
  dockAutoHide: false,
  /* Reopen the windows that were on screen last time the desktop loaded. */
  restoreSession: true,
  /* The widget rail on the home screen. */
  showWidgets: true,
  wispUrl: "wss://mages.io/wisp/",
  /* Veltriax exit location: "" leaves the browser APIs alone, an id from
     browser-location.js makes geolocation/timezone answer for that place. */
  exitLocation: "",
  matchLocationApis: true,
  wispFallbacks: [
    "wss://mages.io/wisp/",
    "wss://lichology.com/wisp/",
    "wss://definitelyscience.com/wisp/",
  ],
  wispAutoFailover: true,
  /* "curl" = libcurl.js (curl's HTTP stack, survives sites that reject epoxy's
     HTTP/2 client). "epoxy" = the Rust transport, faster but often blocked. */
  wispTransport: "curl",
  /* Purge the proxy cookie jar when the browser opens, i.e. forget everything. */
  keepCookies: true,
  searchEngine: "duckduckgo",
  browserHome: "veltrion://newtab",
  bootSeen: false,
  firstRunDone: false,
  installedAt: 0,
  updateChannel: "stable",
};

/* ------------------------------------------------------------------ tiny
   event bus shared by the whole shell
   ------------------------------------------------------------------ */
/** Open windows, kept between loads so the desktop comes back as it was. */
export const WINDOW_SESSION_KEY = "veltrion.session.v1";

const listeners = new Map();

export function on(event, handler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  return () => listeners.get(event)?.delete(handler);
}

export function emit(event, payload) {
  for (const handler of listeners.get(event) || []) {
    try {
      handler(payload);
    } catch (error) {
      console.error(`Veltrion: listener for "${event}" failed`, error);
    }
  }
}

/* -------------------------------------------------------------- settings --- */
let settingsCache = null;

export function getSettings() {
  if (settingsCache) return settingsCache;
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
  } catch {
    stored = {};
  }
  settingsCache = { ...DEFAULT_SETTINGS, ...stored };
  return settingsCache;
}

export function saveSettings(patch, { silent = false } = {}) {
  const next = { ...getSettings(), ...patch };
  settingsCache = next;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch (error) {
    console.warn("Veltrion: could not persist settings", error);
  }
  if (!silent) emit("settings", next);
  return next;
}

export function resetSettings() {
  settingsCache = { ...DEFAULT_SETTINGS };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settingsCache));
  } catch {
    /* ignore */
  }
  emit("settings", settingsCache);
}

/* --------------------------------------------------------------- account --- */
export function getAccount() {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null");
  } catch {
    return null;
  }
}

export function saveAccount(account) {
  try {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
  } catch (error) {
    console.warn("Veltrion: could not persist account", error);
  }
  emit("account", account);
  return account;
}

export function clearAccount() {
  localStorage.removeItem(ACCOUNT_KEY);
  emit("account", null);
}

/* Session = "this browser was already unlocked recently". */
export function getSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

export function setSession(username) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ username, at: Date.now() }));
  } catch {
    /* ignore */
  }
}

export function clearSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------ IndexedDB --- */
const DB_NAME = "veltrion";
const DB_VERSION = 1;
export const STORES = ["fs", "apps", "kv"];

let dbPromise = null;

export function db() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("fs")) database.createObjectStore("fs", { keyPath: "path" });
      if (!database.objectStoreNames.contains("apps")) database.createObjectStore("apps", { keyPath: "id" });
      if (!database.objectStoreNames.contains("kv")) database.createObjectStore("kv");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function tx(store, mode, run) {
  return db().then(
    (database) =>
      new Promise((resolve, reject) => {
        const transaction = database.transaction(store, mode);
        const objectStore = transaction.objectStore(store);
        let result;
        try {
          result = run(objectStore);
        } catch (error) {
          reject(error);
          return;
        }
        transaction.oncomplete = () => resolve(result && result.__request ? result.__request.result : result);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      }),
  );
}

export function idbPut(store, value, key) {
  return tx(store, "readwrite", (s) => (key === undefined ? s.put(value) : s.put(value, key)));
}
export function idbGet(store, key) {
  return tx(store, "readonly", (s) => ({ __request: s.get(key) }));
}
export function idbDelete(store, key) {
  return tx(store, "readwrite", (s) => s.delete(key));
}
export function idbAll(store) {
  return tx(store, "readonly", (s) => ({ __request: s.getAll() }));
}
export function idbClear(store) {
  return tx(store, "readwrite", (s) => s.clear());
}

/* --------------------------------------------------------------- cookie --- */
/**
 * A tiny "this device recognises you" beacon. localStorage is the source of
 * truth, but cookies survive some cleanup flows that wipe site data, so the
 * sign-in screen can offer to restore a wiped profile from here.
 */
export async function writeBeacon(account) {
  if (!account) {
    document.cookie = "velt_beacon=; path=/; max-age=0; SameSite=Lax";
    return;
  }
  const payload = JSON.stringify({
    u: account.username,
    n: account.displayName,
    g: account.avatar?.glyph || "V",
    h: account.avatar?.hue || 280,
    s: account.salt || "",
    r: account.recovery?.hash?.slice(0, 16) || "",
  });
  const encoded = encodeURIComponent(payload);
  if (encoded.length > 3800) return;
  document.cookie = `velt_beacon=${encoded}; path=/; max-age=31536000; SameSite=Lax`;
}

export function readBeacon() {
  const match = document.cookie.match(/(?:^|;\s*)velt_beacon=([^;]+)/);
  if (!match) return null;
  try {
    return JSON.parse(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- utils --- */
export function uid(prefix = "id") {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function encodeBase64(bytes) {
  let binary = "";
  const view = new Uint8Array(bytes);
  const chunk = 0x8000;
  for (let i = 0; i < view.length; i += chunk) {
    binary += String.fromCharCode.apply(null, view.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function decodeBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
