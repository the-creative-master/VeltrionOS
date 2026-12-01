/**
 * Cookie jar access for the Scramjet proxy.
 *
 * The proxy keeps its cookies in the `$scramjet` IndexedDB database (`cookies`
 * store, single "cookies" record keyed `domain@path@name`) and the service
 * worker caches that jar in memory. Anything that edits the jar has to write
 * IndexedDB *and* tell the worker to reload, or the page keeps seeing the old
 * cookies — that is why this module owns both halves.
 */
const DB_NAME = "$scramjet";
const DB_VERSION = 1;
const STORE = "cookies";
const KEY = "cookies";
const MESSAGE = "cookies:reload";

function openDb() {
  return new Promise((resolve, reject) => {
    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of ["config", "cookies", "redirectTrackers", "referrerPolicies", "publicSuffixList"]) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** The raw jar: `{ "domain@path@name": cookie }`. */
export async function readJar() {
  const db = await openDb();
  try {
    const jar = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve(request.result || {});
      request.onerror = () => reject(request.error);
    });
    return jar && typeof jar === "object" ? jar : {};
  } finally {
    db.close();
  }
}

export async function writeJar(jar) {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(jar || {}, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Tell the service worker to drop its cached jar and re-read IndexedDB. */
export function notifyServiceWorker() {
  try {
    navigator.serviceWorker?.controller?.postMessage({ veltrion$type: MESSAGE });
  } catch {
    /* no controller — the worker will read the jar on its next start */
  }
}

export function cookieHost(cookie) {
  const domain = String(cookie?.domain || "").replace(/^\./, "").toLowerCase();
  return domain || "unknown";
}

/** Cookie count per host, biggest first. */
export function sites(jar) {
  const map = new Map();
  for (const cookie of Object.values(jar || {})) {
    const host = cookieHost(cookie);
    map.set(host, (map.get(host) || 0) + 1);
  }
  return [...map.entries()].map(([host, count]) => ({ host, count })).sort((a, b) => b.count - a.count);
}

export function expandHosts(hosts) {
  const out = new Set();
  for (const host of hosts) {
    for (const entry of String(host).split(",")) {
      const clean = entry.trim().toLowerCase();
      if (clean) out.add(clean);
    }
  }
  return [...out];
}

/** Cookies that a browser would send to (or that belong to) this host. */
export function matchesHost(cookie, host) {
  const domain = cookieHost(cookie);
  const target = String(host || "").toLowerCase();
  if (!target || !domain) return false;
  if (domain === target) return true;
  if (target.endsWith("." + domain)) return true; // parent-domain cookie
  if (domain.endsWith("." + target)) return true; // sub-domain cookie
  return false;
}

export async function countForHost(host) {
  const jar = await readJar();
  return Object.values(jar).filter((cookie) => matchesHost(cookie, host)).length;
}

/** Drop every cookie for a host (and its sub/parent domains). */
export async function clearHost(host) {
  const jar = await readJar();
  let removed = 0;
  for (const [key, cookie] of Object.entries(jar)) {
    if (matchesHost(cookie, host)) {
      delete jar[key];
      removed++;
    }
  }
  if (removed) {
    await writeJar(jar);
    notifyServiceWorker();
  }
  return removed;
}

export async function clearAll() {
  const jar = await readJar();
  const removed = Object.keys(jar).length;
  await writeJar({});
  notifyServiceWorker();
  return removed;
}

/** Drop cookies of sites whose owner asked not to keep them. */
export async function enforcePolicy(allowedFor) {
  const jar = await readJar();
  let removed = 0;
  for (const [key, cookie] of Object.entries(jar)) {
    if (!allowedFor(cookieHost(cookie))) {
      delete jar[key];
      removed++;
    }
  }
  if (removed) {
    await writeJar(jar);
    notifyServiceWorker();
  }
  return removed;
}
