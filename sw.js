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
/* The mount: "/" on your own origin, "/VeltrionOS/" under a Pages project
 * site. Everything below is built from it, and `importScripts` is relative to
 * this file so the engine loads from the same place. */
const MOUNT = new URL(self.registration.scope).pathname.replace(/\/?$/, "/");
const PROXY_PREFIX = `${MOUNT}scram/service/`;
const APPFS_PREFIX = `${MOUNT}appfs/`;

importScripts("scram/scramjet.all.js");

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
/* The page posts its config to the worker, but that path only assigns
 * `worker.config` and leaves the module-global rewrite config unset, so every
 * rewrite crashed on `prefix` and the frame stayed blank. Load from IndexedDB
 * instead (the controller writes the same config there during init). */
let scramjetConfigured = false;
const scramjetReady = ensureScramjetSchema().then(() => {
  try {
    const ScramjetServiceWorker = $scramjetLoadWorker().ScramjetServiceWorker;
    scramjet = new ScramjetServiceWorker();
  } catch (error) {
    console.warn("Veltrion SW: scramjet unavailable", error);
  }
});

async function ensureScramjetConfig(maxWait = 5000) {
  if (!scramjet || scramjetConfigured) return Boolean(scramjet);
  const started = Date.now();
  while (Date.now() - started < maxWait) {
    delete scramjet.config;
    try {
      await scramjet.loadConfig();
    } catch (error) {
      console.warn("Veltrion SW: config load failed", error);
    }
    if (scramjet.config) {
      scramjetConfigured = true;
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  return false;
}

/** Re-read the cookie jar after the page edited it in IndexedDB. */
async function reloadCookies() {
  if (!scramjet) return;
  try {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("$scramjet", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const jar = await new Promise((resolve, reject) => {
      const tx = db.transaction("cookies", "readonly");
      const request = tx.objectStore("cookies").get("cookies");
      request.onsuccess = () => resolve(request.result || {});
      request.onerror = () => reject(request.error);
    });
    db.close();
    scramjet.cookieStore.load(JSON.stringify(jar || {}));
    console.log("Veltrion SW: cookie jar reloaded", Object.keys(jar || {}).length, "cookie(s)");
  } catch (error) {
    console.warn("Veltrion SW: cookie reload failed", error);
  }
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.veltrion$type !== "cookies:reload") return;
  if (typeof event.waitUntil === "function") event.waitUntil(reloadCookies());
  else reloadCookies();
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

/* ------------------------------------------------------------------ html --- */
/**
 * Imported pages are served from /appfs/<id>/<path>, so relative asset URLs
 * already resolve. Two things still break them:
 *   - pages loaded from a subfolder that use "../" or "/"-absolute URLs
 *   - bundler output that hard-codes "/assets/..."
 * We rewrite root-absolute URLs onto the app prefix and inject a <base> so the
 * page keeps its own directory as the resolution root.
 */
function escapeAttr(value) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function rewriteHtml(html, appId, dir) {
  const prefix = `${APPFS_PREFIX}${appId}/`;
  const baseHref = `${prefix}${dir ? `${dir}/` : ""}`;

  /* Point root-absolute URLs at the app root instead of the OS root. */
  const rebase = (value) => {
    if (!value) return value;
    if (value.startsWith("//") || /^[a-z]+:/i.test(value)) return value; // protocol / data / blob
    if (value.startsWith("/")) return prefix + value.slice(1);
    return value;
  };

  let out = html;

  /* src=, href=, poster=, action= … but not srcset (handled separately). */
  out = out.replace(/(\s(?:src|href|poster|action|data-src)\s*=\s*)(["'])([^"']*)\2/gi, (whole, lead, quote, value) => {
    return `${lead}${quote}${rebase(value.trim())}${quote}`;
  });

  /* srcset="a.png 1x, b.png 2x" */
  out = out.replace(/(\ssrcset\s*=\s*)(["'])([^"']*)\2/gi, (whole, lead, quote, value) => {
    const next = value
      .split(",")
      .map((part) => {
        const [url, ...rest] = part.trim().split(/\s+/);
        return [rebase(url), ...rest].join(" ");
      })
      .join(", ");
    return `${lead}${quote}${next}${quote}`;
  });

  /* Inline styles: url(/img/x.png) */
  out = out.replace(/url\(\s*(['"]?)(\/[^)'"]+)\1\s*\)/gi, (whole, quote, value) => `url(${quote}${prefix}${value.slice(1)}${quote})`);

  /* A <base> keeps relative URLs anchored to the file's own folder even when
     the document is later moved inside a frame with a different URL. */
  if (/<base\s/i.test(out)) {
    out = out.replace(/<base\s[^>]*>/i, `<base href="${escapeAttr(baseHref)}">`);
  } else if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, `<head$1><base href="${escapeAttr(baseHref)}">`);
  } else {
    out = `<base href="${escapeAttr(baseHref)}">${out}`;
  }

  out = injectUrlGuard(out, appId, baseHref);
  return out;
}

/**
 * Bundled apps call fetch("/api/x") and new Worker("/w.js") against the site
 * root. This preamble (runs before any app script) retargets those onto the
 * app's own prefix so they read the installed files instead of the OS shell.
 */
function injectUrlGuard(html, appId, baseHref) {
  const prefix = `${APPFS_PREFIX}${appId}/`;
  const script = `<script data-veltrion-guard>
(function () {
  var prefix = ${JSON.stringify(prefix)};
  var RESERVED = ["/appfs/", "/vfs/", "/scram/"];
  function fix(url) {
    if (typeof url !== "string" || url.charAt(0) !== "/") return url;
    if (url.charAt(1) === "/") return url;
    if (url.indexOf(prefix) === 0) return url;
    if (RESERVED.some(function (path) { return url.indexOf(path) === 0; })) return url;
    return prefix + url.slice(1);
  }
  var nativeFetch = window.fetch;
  if (nativeFetch) {
    window.fetch = function (input, init) {
      if (typeof input === "string") return nativeFetch.call(this, fix(input), init);
      if (input && typeof input.url === "string") {
        var fixed = fix(input.url);
        if (fixed !== input.url) input = new Request(fixed, input);
      }
      return nativeFetch.call(this, input, init);
    };
  }
  var nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    var args = Array.prototype.slice.call(arguments);
    args[1] = fix(url);
    return nativeOpen.apply(this, args);
  };
  ["Worker", "SharedWorker", "EventSource"].forEach(function (name) {
    var Native = window[name];
    if (!Native) return;
    function Wrapped(url, options) { return new Native(fix(String(url)), options); }
    Wrapped.prototype = Native.prototype;
    window[name] = Wrapped;
  });
})();
</script>`;

  if (/<head[^>]*>/i.test(html)) return html.replace(/<head([^>]*)>/i, `<head$1>${script}`);
  return `${script}${html}`;
}

function rewriteCss(css, appId) {
  const prefix = `${APPFS_PREFIX}${appId}/`;
  return css.replace(/url\(\s*(['"]?)(\/[^)'"]+)\1\s*\)/gi, (whole, quote, value) => `url(${quote}${prefix}${value.slice(1)}${quote})`);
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
      /* Directory request without a trailing index, or an SPA route: fall back
         to index.html in that folder, then to the app's own entry. */
      const folder = normalizePath(`/apps/${appId}/${tail.slice(0, -1).join("/")}`);
      const fallbacks = [
        normalizePath(`${folder}/index.html`),
        normalizePath(`/apps/${appId}/index.html`),
        normalizePath(`/apps/${appId}/${entry}`),
      ];
      for (const candidate of fallbacks) {
        const next = await readRecord("fs", candidate, db);
        if (next && /^text\/html/.test(next.mime || guessMime(candidate))) {
          record = next;
          vfsPath = candidate;
          break;
        }
      }
    }
    if (!record) {
      return new Response(
        `<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;background:#08090f;color:#a2a8c6;display:grid;place-items:center;height:100vh;margin:0">
          <div style="text-align:center"><h1 style="color:#fff;font-size:18px">Missing file</h1>
          <p style="font-family:ui-monospace,monospace;font-size:12px">${vfsPath}</p>
          <p style="font-size:12px;opacity:.6">The app is installed, but this file was not downloaded from the repository.</p></div></body>`,
        { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }

    const mime = record.mime || guessMime(vfsPath);
    const headers = {
      "Content-Type": mime,
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    };

    /* Text documents that other files depend on get their paths normalised. */
    const dir = vfsPath.slice(`/apps/${appId}/`.length).split("/").slice(0, -1).join("/");
    const isHtml = /^text\/html/.test(mime);
    const isCss = /^text\/css/.test(mime);

    if (!record.blob && typeof record.content === "string" && (isHtml || isCss)) {
      const body = isHtml ? rewriteHtml(record.content, appId, dir) : rewriteCss(record.content, appId);
      return new Response(body, { headers });
    }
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
      if (!(await ensureScramjetConfig())) {
        return new Response("The proxy is still starting — reload this tab in a moment.", { status: 503 });
      }
      try {
        if (scramjet.route(event)) return await scramjet.fetch(event);
      } catch (error) {
        console.warn("Veltrion SW: proxy failure", error);
        return new Response(`Veltrion proxy error: ${error?.message || error}`, { status: 502 });
      }
      return fetch(event.request);
    })(),
  );
});
