/* global $scramjetLoadWorker */
/**
 * Veltrion OS — root service worker.
 *
 * Two jobs:
 *  1. /scram/service/*  → the Scramjet proxy engine (wisp transport lives in the
 *     page via bare-mux + epoxy, so the worker only rewrites and fetches).
 *  2. /appfs/<appId>/*  → serves files that live in the Veltrion virtual
 *     filesystem, so imported apps can use relative asset paths normally.
 */
importScripts("/scram/scramjet.all.js");

const PROXY_PREFIX = "/scram/service/";
const APPFS_PREFIX = "/appfs/";

/* ------------------------------------------------------------------ setup --- */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

/* Scramjet reads its config from IndexedDB, and both sides open the same
 * database. Creating the stores up front removes the upgrade race. */
const STORES = ["config", "cookies", "redirectTrackers", "referrerPolicies", "publicSuffixList"];

function ensureScramjetSchema() {
  return new Promise((resolve) => {
    let request;
    try {
      request = indexedDB.open("$scramjet", 1);
    } catch {
      resolve();
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    };
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
    request.onerror = () => resolve();
  });
}

let scramjet = null;
const scramjetReady = ensureScramjetSchema().then(() => {
  try {
    const ScramjetServiceWorker = $scramjetLoadWorker().ScramjetServiceWorker;
    scramjet = new ScramjetServiceWorker();
  } catch (error) {
    console.warn("Veltrion SW: scramjet unavailable", error);
  }
});

/* ------------------------------------------------------------------- vfs --- */
function openVfs() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("veltrion", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("fs")) db.createObjectStore("fs", { keyPath: "path" });
      if (!db.objectStoreNames.contains("apps")) db.createObjectStore("apps", { keyPath: "id" });
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readRecord(storeName, key, db) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readonly");
    const request = transaction.objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

const FALLBACK_MIME = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  wasm: "application/wasm",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
};

function guessMime(path) {
  const ext = path.split(".").pop().toLowerCase();
  return FALLBACK_MIME[ext] || "application/octet-stream";
}

function normalizePath(path) {
  const parts = path.split("/").filter(Boolean);
  const stack = [];
  for (const part of parts) {
    if (part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return "/" + stack.join("/");
}

async function serveVfsFile(request) {
  const url = new URL(request.url);
  const vfsPath = normalizePath(decodeURIComponent(url.pathname.slice("/vfs/".length)));
  const db = await openVfs();
  try {
    const record = await readRecord("fs", vfsPath, db);
    if (!record) return new Response("Not found", { status: 404 });
    const headers = {
      "Content-Type": record.mime || guessMime(vfsPath),
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    };
    if (record.blob) return new Response(record.blob, { headers });
    return new Response(record.content ?? "", { headers });
  } finally {
    db.close();
  }
}

async function serveAppFile(request) {
  const url = new URL(request.url);
  let rel = decodeURIComponent(url.pathname.slice(APPFS_PREFIX.length));
  const [appId, ...tail] = rel.split("/");
  if (!appId) return new Response("Not found", { status: 404 });

  const db = await openVfs();
  try {
    const app = await readRecord("apps", appId, db);
    const entry = app?.entry || "index.html";
    let vfsPath = normalizePath(`/apps/${appId}/${tail.join("/")}`);
    let record = await readRecord("fs", vfsPath, db);

    if (!record && (tail.length === 0 || !tail.join("/").includes("."))) {
      vfsPath = normalizePath(`/apps/${appId}/${entry}`);
      record = await readRecord("fs", vfsPath, db);
    }
    if (!record && !tail.join("/").includes(".") && app?.entry) {
      record = await readRecord("fs", normalizePath(`/apps/${appId}/${entry}`), db);
    }
    if (!record) {
      return new Response(
        `<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;background:#08090f;color:#a2a8c6;display:grid;place-items:center;height:100vh;margin:0">
          <div style="text-align:center"><h1 style="color:#fff;font-size:18px">Missing file</h1><p>${vfsPath}</p></div></body>`,
        { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }

    const headers = {
      "Content-Type": record.mime || guessMime(vfsPath),
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    };
    if (record.blob) return new Response(record.blob, { headers });
    return new Response(record.content ?? "", { headers });
  } finally {
    db.close();
  }
}

/* ----------------------------------------------------------------- fetch --- */
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  if (url.origin === self.location.origin && url.pathname.startsWith("/vfs/")) {
    event.respondWith(serveVfsFile(event.request).catch(() => new Response("VFS error", { status: 500 })));
    return;
  }

  if (url.origin === self.location.origin && url.pathname.startsWith(APPFS_PREFIX)) {
    event.respondWith(serveAppFile(event.request).catch(() => new Response("VFS error", { status: 500 })));
    return;
  }

  if (!url.pathname.startsWith(PROXY_PREFIX)) return;

  event.respondWith(
    (async () => {
      await scramjetReady;
      if (!scramjet) return new Response("Proxy engine unavailable", { status: 503 });
      try {
        await scramjet.loadConfig();
        if (scramjet.route(event)) return await scramjet.fetch(event);
      } catch (error) {
        console.warn("Veltrion SW: proxy failure", error);
        return new Response(`Veltrion proxy error: ${error?.message || error}`, { status: 502 });
      }
      return fetch(event.request);
    })(),
  );
});
