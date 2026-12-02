/**
 * Veltriax — the browser.
 *
 * Real pages, served through a wisp relay: Scramjet rewrites the web inside a
 * service worker, bare-mux + epoxy carry the socket, and this app is just the
 * chrome around it (tabs, omnibox, bookmarks, relay picker).
 */
import { h, clear } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { getSettings, saveSettings, uid } from "../core/store.js";
import { formatBytes } from "../core/dom.js";
import * as fs from "../core/fs.js";
import * as cookies from "../core/cookies.js";
import { LOCATIONS, locationById, installLocationHooks, zoneLabel } from "./browser-location.js";
import { publicUrl, appRoute } from "../core/public-url.js";

/* The proxy route lives under the mount, so the worker and the page agree on it
   whether the app owns the origin or sits in a subfolder. */
const PROXY_PREFIX = appRoute("scram/service/");

export const WISP_PRESETS = [
  /* Ordered by the community-maintained NLGEP list: connecting percentage first,
     then loading percentage. */
  { label: "mages.io", url: "wss://mages.io/wisp/", note: "great loading" },
  { label: "lichology", url: "wss://lichology.com/wisp/", note: "great loading" },
  { label: "definitelyscience", url: "wss://definitelyscience.com/wisp/", note: "good loading" },
  { label: "motor-cycle-part", url: "wss://motor-cycle-part.org/wisp/", note: "great loading" },
  { label: "Terbium", url: "wss://wisp.terbiumon.top/wisp/", note: "community" },
  { label: "Mercury Workshop", url: "wss://wisp.mercurywork.shop/", note: "public demo · throttled" },
  { label: "Anura", url: "wss://anura.pro/", note: "fair loading" },
  { label: "FreeWisp", url: "wss://wisp.freewisp.org/", note: "community" },
  { label: "gointospace", url: "wss://gointospace.app/wisp/", note: "community" },
  { label: "overcookedchicken", url: "wss://turbo.overcookedchicken.org/wisp/", note: "community" },
  { label: "lrga.space", url: "wss://lrga.space/wisp/", note: "community" },
  { label: "hyprproxy", url: "wss://hyprproxy.lrga.space/wisp/", note: "community" },
  { label: "WebMC", url: "wss://wisp.webmc.fun/wisp/", note: "community" },
];

export const TRANSPORTS = {
  curl: {
    id: "curl",
    label: "curl",
    path: publicUrl("libcurl/veltrion.mjs"),
    note: "compatible",
    blurb: "curl's own HTTP stack — loads YouTube, Cloudflare and other strict sites.",
  },
  epoxy: {
    id: "epoxy",
    label: "epoxy",
    path: publicUrl("epoxy/index.mjs"),
    note: "fast",
    blurb: "Rust HTTP/2 client. Quick, but many large sites reset its connections.",
  },
};

/* ---------------------------------------------------------- site prefs --- */
const SITES_KEY = "veltrion.sites";

function loadSitePrefs() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SITES_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveSitePrefs(prefs) {
  try {
    localStorage.setItem(SITES_KEY, JSON.stringify(prefs));
  } catch {
    /* private mode — the choice lasts for the session only */
  }
}

/** Site key: `www.` is the same site as the bare host. */
export function siteKey(host) {
  return String(host || "").toLowerCase().replace(/^www\./, "");
}

export function sitePref(host) {
  const prefs = loadSitePrefs()[siteKey(host)] || {};
  return { cookies: prefs.cookies !== false };
}

export function setSitePref(host, patch) {
  const key = siteKey(host);
  const prefs = loadSitePrefs();
  prefs[key] = { ...(prefs[key] || {}), ...patch };
  saveSitePrefs(prefs);
  return prefs[key];
}

/* Cookies are only kept for sites that have not opted out. */
async function enforceCookiePolicy() {
  const prefs = loadSitePrefs();
  const denied = Object.keys(prefs).filter((key) => prefs[key]?.cookies === false);
  if (!denied.length) return 0;
  return cookies.enforcePolicy((domain) => prefs[siteKey(domain)]?.cookies !== false);
}

/* Wording shared by the "we do not serve this network" pages that big sites
   put in front of proxy traffic. */
const BLOCK_MARKERS = [
  "blocked due to a network policy",
  "your request has been blocked",
  "we're sorry, but this request was blocked",
  "blocked by network security",
  "blocked by our network security",
  "access denied by network security",
];

export function looksBlocked(text) {
  const haystack = String(text || "").slice(0, 6000).toLowerCase();
  if (!haystack) return false;
  return BLOCK_MARKERS.some((marker) => haystack.includes(marker));
}

const SEARCH = {
  duckduckgo: { label: "DuckDuckGo", url: "https://duckduckgo.com/?q=%s" },
  google: { label: "Google", url: "https://www.google.com/search?q=%s" },
  bing: { label: "Bing", url: "https://www.bing.com/search?q=%s" },
  brave: { label: "Brave", url: "https://search.brave.com/search?q=%s" },
};

const QUICK_LINKS = [
  { label: "DuckDuckGo", url: "https://duckduckgo.com", glyph: "D", color: "#de5833" },
  { label: "Google", url: "https://www.google.com", glyph: "G", color: "#4285f4" },
  { label: "YouTube", url: "https://www.youtube.com", glyph: "▶", color: "#ff0033" },
  { label: "Wikipedia", url: "https://en.wikipedia.org", glyph: "W", color: "#e5e5e5" },
  { label: "GitHub", url: "https://github.com", glyph: "◉", color: "#8b5cf6" },
  { label: "HN", url: "https://news.ycombinator.com", glyph: "Y", color: "#ff6600" },
  { label: "Twitch", url: "https://www.twitch.tv", glyph: "T", color: "#9146ff" },
];

/* ------------------------------------------------------------- scramjet --- */
let scramjetPromise = null;

function loadScramjet() {
  if (scramjetPromise) return scramjetPromise;
  scramjetPromise = new Promise((resolve, reject) => {
    if (window.$scramjetLoadController) {
      resolve(window.$scramjetLoadController().ScramjetController);
      return;
    }
    const script = h("script", { src: publicUrl("scram/scramjet.all.js") });
    script.onload = () => {
      try {
        resolve(window.$scramjetLoadController().ScramjetController);
      } catch (error) {
        reject(error);
      }
    };
    script.onerror = () => reject(new Error("Could not load the Scramjet engine"));
    document.head.append(script);
  });
  return scramjetPromise;
}

let controllerPromise = null;

function getController() {
  if (controllerPromise) return controllerPromise;
  controllerPromise = (async () => {
    const ScramjetController = await loadScramjet();
    const controller = new ScramjetController({
      prefix: PROXY_PREFIX,
      files: {
        wasm: publicUrl("scram/scramjet.wasm.wasm"),
        all: publicUrl("scram/scramjet.all.js"),
        sync: publicUrl("scram/scramjet.sync.js"),
      },
      flags: {
        serviceworkers: false,
        syncxhr: false,
        strictRewrites: true,
        rewriterLogs: false,
        captureErrors: true,
        cleanErrors: false,
        scramitize: false,
        /* Rewriting source maps costs a lot of CPU on big bundles and nobody
           reads them in a proxy; downloads are handed to the app instead. */
        sourcemaps: true,
        interceptDownloads: true,
      },
    });
    await controller.init();
    return controller;
  })();
  controllerPromise.catch(() => {
    controllerPromise = null;
  });
  return controllerPromise;
}

/* ------------------------------------------------------------- transport --- */
let connection = null;

function getConnection() {
  if (!connection) {
    const BareMux = window.BareMux;
    if (!BareMux) throw new Error("bare-mux failed to load");
    connection = new BareMux.BareMuxConnection(publicUrl("baremux/worker.js"));
  }
  return connection;
}

let installedWisp = null;

async function installTransport(wispUrl, transportId = "curl") {
  const conn = getConnection();
  const transport = TRANSPORTS[transportId] || TRANSPORTS.curl;
  const key = `${transport.id}|${wispUrl}`;
  if (installedWisp === key) return transport;
  try {
    await conn.setTransport(transport.path, [{ wisp: wispUrl }]);
  } catch (error) {
    /* The shared bare-mux worker can still be booting on first use. */
    await new Promise((resolve) => setTimeout(resolve, 250));
    await conn.setTransport(transport.path, [{ wisp: wispUrl }]);
    if (error) console.warn("Veltrion: transport retry after", error.message);
  }
  installedWisp = key;
  return transport;
}

export function probeWisp(url, timeout = 4500) {
  return new Promise((resolve) => {
    const started = performance.now();
    let socket;
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      try {
        socket?.close();
      } catch {
        /* ignore */
      }
      resolve({ ok, ms: Math.round(performance.now() - started), url });
    };
    try {
      socket = new WebSocket(url);
    } catch {
      finish(false);
      return;
    }
    const timer = setTimeout(() => finish(false), timeout);
    socket.onopen = () => {
      clearTimeout(timer);
      finish(true);
    };
    socket.onerror = () => {
      clearTimeout(timer);
      finish(false);
    };
    socket.onclose = () => {
      clearTimeout(timer);
      finish(false);
    };
  });
}

/**
 * Relays die regularly, so the first navigation of a session probes the chosen
 * server and falls back down the list until one answers.
 */
export async function findWorkingRelay(preferred, onStatus) {
  const order = [...new Set([preferred, ...WISP_PRESETS.map((preset) => preset.url)].filter(Boolean))];
  const raceSize = Math.min(3, order.length);

  /* Race the shortlist so a dead relay costs one timeout, not one per server. */
  onStatus?.(`probing ${raceSize} relays…`);
  const racers = order.slice(0, raceSize).map((url) =>
    probeWisp(url, 3000).then((probe) => {
      if (!probe.ok) throw new Error("down");
      return { url, ms: probe.ms, probe };
    }),
  );
  try {
    const winner = await Promise.any(racers);
    return winner;
  } catch {
    /* every racer is down — walk the rest one at a time */
  }

  for (const url of order.slice(raceSize)) {
    onStatus?.(`trying ${hostOf(url)}…`);
    const probe = await probeWisp(url, 2500);
    if (probe.ok) return { url, ms: probe.ms, probe };
  }
  return null;
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}


function normalizeTarget(input, engine = "duckduckgo") {
  const value = String(input || "").trim();
  if (!value) return null;
  if (/^(https?|wss?):\/\//i.test(value)) return value;
  const looksLikeHost = /^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(value) || value === "localhost";
  if (looksLikeHost) return `https://${value}`;
  return (SEARCH[engine] || SEARCH.duckduckgo).url.replace("%s", encodeURIComponent(value));
}

function prettyUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.href;
  } catch {
    return url;
  }
}

/* ----------------------------------------------------------------- view --- */
export function mount({ body, desktop, args, win }) {
  const settings = getSettings();
  let searchEngine = settings.searchEngine || "duckduckgo";
  let wispUrl = settings.wispUrl || WISP_PRESETS[0].url;
  /* Exit location: which place the proxied pages think they are in. */
  let exitLocationId = settings.exitLocation || "";
  let matchLocationApis = settings.matchLocationApis !== false;
  let transportId = TRANSPORTS[settings.wispTransport] ? settings.wispTransport : "curl";
  let relayVerified = null;
  let sitePanel = null;

  /* Scramjet hands intercepted downloads to a window client instead of letting
     the browser navigate to the file. Save them into the virtual filesystem so
     they show up in Files like any other document. */
  const downloads = [];
  const onProxyMessage = async (event) => {
    const data = event.data;
    if (!data || data.scramjet$type !== "download" || !data.download) return;
    const dl = data.download;
    let name = String(dl.filename || "").trim();
    if (!name) {
      try {
        name = decodeURIComponent(new URL(dl.url).pathname.split("/").filter(Boolean).pop() || "");
      } catch {
        name = "";
      }
    }
    name = (name || "download").replace(/[\\/:*?"<>|]+/g, "-").slice(-120);
    const dot = name.lastIndexOf(".");
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    let path = `/Downloads/${name}`;
    for (let n = 2; (await fs.exists(path)) && n < 200; n++) path = `/Downloads/${base} (${n})${ext}`;

    try {
      const blob =
        dl.body instanceof ReadableStream
          ? await new Response(dl.body).blob()
          : new Blob([dl.body ?? ""], { type: dl.type || "application/octet-stream" });
      await fs.writeFile(path, new Blob([blob], { type: dl.type || blob.type || "application/octet-stream" }));
      downloads.push({ path, at: Date.now() });
      desktop.toasts.success("Download saved", `${path.replace("/Downloads/", "")} · ${formatBytes(blob.size)}`);
    } catch (error) {
      desktop.toasts.error("Download failed", String(error?.message || error));
    }
  };
  try {
    navigator.serviceWorker?.addEventListener("message", onProxyMessage);
  } catch {
    /* no service worker — downloads just fall back to the browser */
  }
  let tabs = [];
  let activeId = null;
  let history = [];
  let bookmarks = loadJSON("veltrion.bookmarks", []);
  let browsing = loadJSON("veltrion.history", []);

  const tabStrip = h("div", { class: "browser-tabs" });
  const omni = h("input", {
    type: "text",
    placeholder: "Search or enter address",
    spellcheck: "false",
    autocomplete: "off",
    "aria-label": "Address and search bar",
  });
  const statusText = h("span", {}, "relay idle");
  const statusDot = h("span", { class: "dot", style: { color: "var(--dim)" } });
  const statusRight = h("span", { class: "sep" }, `${WISP_PRESETS.length} relays known`);

  const backBtn = h("button", { class: "icon-btn", type: "button", title: "Back", onclick: () => go(-1) }, icon("back"));
  const forwardBtn = h("button", { class: "icon-btn", type: "button", title: "Forward", onclick: () => go(1) }, icon("forward"));
  const reloadBtn = h("button", { class: "icon-btn", type: "button", title: "Reload", onclick: () => reload() }, icon("refresh"));
  const homeBtn = h("button", { class: "icon-btn", type: "button", title: "New tab", onclick: () => newTab() }, icon("home"));
  const starBtn = h("button", { class: "icon-btn", type: "button", title: "Bookmark this page", onclick: () => toggleBookmark() }, icon("star"));
  const shieldChip = h(
    "button",
    { class: "chip accent", type: "button", title: "Relay settings", onclick: (event) => toggleWispPanel(event) },
    statusDot,
    "wisp",
  );
  const siteChip = h(
    "button",
    { class: "chip", type: "button", title: "Site settings: cookies", onclick: () => toggleSitePanel() },
    icon("shield"),
    "site",
  );
  const locationChip = h(
    "button",
    { class: "chip", type: "button", title: "Exit location", onclick: () => toggleLocationPanel() },
    icon("globe"),
    "location",
  );
  function renderLocationChip() {
    const location = locationById(exitLocationId);
    locationChip.replaceChildren(icon("globe"), location ? location.city : "location");
    locationChip.classList.toggle("accent", Boolean(location));
    locationChip.title = location
      ? `Exit location: ${location.city}, ${location.country}`
      : "Exit location: wherever your network is";
  }
  renderLocationChip();
  const menuBtn = h("button", { class: "icon-btn", type: "button", title: "Menu", onclick: (event) => openMenu(event) }, icon("dots"));

  const bar = h(
    "div",
    { class: "browser-bar" },
    backBtn,
    forwardBtn,
    reloadBtn,
    homeBtn,
    h("div", { class: "omni" }, icon("search"), omni, starBtn),
    locationChip,
    siteChip,
    shieldChip,
    menuBtn,
  );

  const viewport = h("div", { class: "viewport", "data-state": "idle" });
  const statusBar = h("div", { class: "browser-status" }, statusDot, statusText, h("div", { class: "spacer", style: { flex: "1" } }), statusRight);

  body.append(
    h("div", { class: "browser" }, tabStrip, bar, viewport, statusBar),
  );

  /* ------------------------------------------------------------- tabs --- */
  function loadJSON(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
    } catch {
      return fallback;
    }
  }
  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  }

  function renderTabStrip() {
    tabStrip.replaceChildren(
      ...tabs.map((tab) =>
        h(
          "div",
          {
            class: `btab${tab.id === activeId ? " active" : ""}`,
            onclick: () => activate(tab.id),
            onauxclick: (event) => {
              if (event.button === 1) closeTab(tab.id);
            },
            title: tab.url || "New tab",
          },
          h("span", { class: "fav", style: { background: tab.home ? "linear-gradient(135deg,var(--accent),var(--accent-2))" : "#4b5563" } }),
          h("span", { class: "t" }, tab.title || "New tab"),
          h(
            "button",
            {
              class: "x",
              type: "button",
              "aria-label": "Close tab",
              onclick: (event) => {
                event.stopPropagation();
                closeTab(tab.id);
              },
            },
            icon("close"),
          ),
        ),
      ),
      h("button", { class: "btab-add", type: "button", title: "New tab", onclick: () => newTab() }, icon("plus")),
    );
  }

  function newTab(url = null) {
    const tab = {
      id: uid("tab"),
      title: "New tab",
      url: null,
      frame: null,
      home: true,
      history: [],
      index: -1,
      loading: false,
    };
    tabs.push(tab);
    activeId = tab.id;
    showTab(tab);
    renderTabStrip();
    if (url) navigate(url, tab);
    else omni.value = "";
    setTimeout(() => omni.focus(), 40);
    return tab;
  }

  function activate(id) {
    activeId = id;
    const tab = tabs.find((item) => item.id === id);
    if (!tab) return;
    showTab(tab);
    renderTabStrip();
    omni.value = tab.url || "";
    updateNavState(tab);
  }

  function closeTab(id) {
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index === -1) return;
    tabs[index].frame?.remove();
    tabs.splice(index, 1);
    if (activeId === id) {
      const next = tabs[Math.max(0, index - 1)];
      if (next) activate(next.id);
      else newTab();
    }
    renderTabStrip();
  }

  function showTab(tab) {
    for (const item of tabs) {
      if (item.frame) item.frame.style.display = item === tab ? "block" : "none";
      if (item.homePage) item.homePage.style.display = item === tab ? "" : "none";
    }
    if (!tab.frame && !tab.homePage) renderNewTab(tab);
    const home = tab.homePage;
    if (home) home.style.display = "";
    viewport.dataset.state = tab.url ? "browsing" : "idle";
    omni.value = tab.url || "";
    updateNavState(tab);
  }

  function updateNavState(tab) {
    if (!tab) return;
    backBtn.style.opacity = tab.index > 0 ? "1" : "0.35";
    forwardBtn.style.opacity = tab.index >= 0 && tab.index < tab.history.length - 1 ? "1" : "0.35";
    starBtn.style.color = bookmarks.some((item) => item.url === tab.url) ? "var(--warn)" : "";
  }

  /* ---------------------------------------------------------- new tab --- */
  function renderNewTab(tab) {
    const searchInput = h("input", {
      placeholder: `Search with ${SEARCH[searchEngine].label}`,
      spellcheck: "false",
      onkeydown: (event) => {
        if (event.key === "Enter") {
          navigate(searchInput.value, tab);
        }
      },
    });

    const links = h(
      "div",
      { class: "quick-links" },
      ...QUICK_LINKS.map((link) =>
        h(
          "button",
          { class: "quick-link", type: "button", onclick: () => navigate(link.url, tab) },
          h("span", { class: "ql-icon", style: { background: link.color, color: "#08080f" } }, link.glyph),
          h("span", {}, link.label),
        ),
      ),
    );

    const note = h(
      "div",
      { class: "hint", style: { maxWidth: "520px", textAlign: "center" } },
      "Traffic is relayed through the selected wisp server by the built-in proxy engine. Some sites (banking, DRM video) refuse proxy traffic outright, and heavy JavaScript app shells are hit and miss.",
    );

    const home = h(
      "div",
      { class: "newtab" },
      h("div", { class: "newtab-mark" }, icon("browser"), h("span", {}, "Veltriax")),
      h("div", { class: "newtab-search" }, icon("search"), searchInput),
      links,
      note,
    );
    tab.homePage = home;
    viewport.append(home);
    setTimeout(() => searchInput.focus(), 60);
  }

  /* --------------------------------------------------------- navigation --- */
  function describeTrace(raw) {
    const text = String(raw || "").replace(/^Message:\s*/i, "").trim();
    if (/WebSocketConnectFailed|websocket did not open/i.test(text)) return "the relay refused the WebSocket connection";
    if (/IncompleteMessage|connection closed before message completed/i.test(text)) return "the relay dropped the connection mid-response";
    if (/ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED/i.test(text)) return "that domain could not be resolved";
    if (/certificate|TLS|SSL handshake/i.test(text)) return "the TLS handshake failed";
    return text.split("\n").filter(Boolean)[0]?.slice(0, 140) || "unknown proxy error";
  }

  /** True when the frame is showing Scramjet's error page; reports it once. */
  function blockedPage(tab) {
    try {
      const text = tab.frame?.contentDocument?.body?.innerText;
      return looksBlocked(text);
    } catch {
      return false;
    }
  }

  let notice = null;

  function dismissNotice() {
    notice?.remove();
    notice = null;
  }

  function showNotice(title, text, actions = []) {
    dismissNotice();
    notice = h(
      "div",
      { class: "browser-notice" },
      icon("info"),
      h("div", { class: "grow" }, h("b", {}, title), h("div", { class: "hint" }, text)),
      ...actions.map((action) => h("button", { class: "btn small", type: "button", onclick: action.onClick }, action.label)),
      h("button", { class: "icon-btn", type: "button", onclick: dismissNotice, "aria-label": "Dismiss" }, icon("close")),
    );
    bar.after(notice);
  }

  /* Big sites answer proxy traffic with a "blocked by network security" page.
     There are only two honest ways past it from here: speak TLS the way the
     browser does, and come from a different address (another relay). */
  function handleBlockedPage(tab) {
    /* load + the delayed checks can all see the same page; handle it once. */
    if (tab.blockedAt && Date.now() - tab.blockedAt < 2500) return;
    tab.blockedAt = Date.now();

    /* 1. libcurl's TLS fingerprint reads as a script; the browser's does not. */
    if (!tab.transportSwitched) {
      tab.transportSwitched = true;
      const other = transportId === "curl" ? "epoxy" : "curl";
      transportId = other;
      installedWisp = null;
      /* The relay answered fine — only the TLS fingerprint changes, so keep it. */
      saveSettings({ wispTransport: other });
      statusText.textContent = `retrying with ${TRANSPORTS[other].label}…`;
      desktop.toasts.info("Retrying with the browser's TLS", `${TRANSPORTS[other].label} looks like the browser itself instead of a script.`);
      const target = tab.url;
      setTimeout(() => {
        if (target) navigate(target, tab);
      }, 900);
      return;
    }

    /* 2. The verdict is mostly about the address, so try another relay — three
       of them, then stop. Cycling thirteen relays with probing between each
       would take minutes. */
    const MAX_RELAY_TRIES = 3;
    const tried = tab.blockedRelays || (tab.blockedRelays = []);
    if (!tried.includes(wispUrl)) tried.push(wispUrl);
    const nextRelay =
      tried.length < MAX_RELAY_TRIES
        ? WISP_PRESETS.map((preset) => preset.url).find((url) => !tried.includes(url))
        : null;
    if (nextRelay) {
      tried.push(nextRelay);
      wispUrl = nextRelay;
      installedWisp = null;
      /* Trust the pick for this attempt: probing every preset first turns one
         block page into a minute of silent relay checks. If the relay is dead
         the ordinary failure ladder takes over. */
      relayVerified = nextRelay;
      saveSettings({ wispUrl: nextRelay });
      desktop.wispState = { connected: true, url: nextRelay };
      statusRight.textContent = `relay ${hostOf(nextRelay)}`;
      statusText.textContent = `blocked — moving to ${hostOf(nextRelay)}…`;
      desktop.toasts.warn("The site blocked that relay", `Its address is refusing proxy traffic — trying ${hostOf(nextRelay)}.`);
      const target = tab.url;
      setTimeout(() => {
        if (target) navigate(target, tab);
      }, 900);
      return;
    }

    /* 3. Out of moves: say so plainly and leave the operator in control. */
    statusText.textContent = "blocked by the site";
    statusDot.style.color = "var(--danger)";
    showNotice(
      "This site is blocking the relays we tried",
      "It refuses these relays' addresses and libcurl's TLS fingerprint. Another relay is the only way through — the browser cannot change its network path.",
      [
        { label: "Relay settings", onClick: () => toggleWispPanel() },
        { label: "Retry", onClick: () => { tab.blockedRelays = []; tab.transportSwitched = false; if (tab.url) navigate(tab.url, tab); } },
      ],
    );
  }

  function checkProxyError(tab) {
    const frame = tab.frame;
    const trace = frame?.contentDocument?.querySelector?.("#errorTrace")?.value;
    if (!trace) return false;
    if (tab.reportedTrace === trace) return true;
    tab.reportedTrace = trace;
    /* One recovery action per tab per few seconds: the error page can be seen
       by the load event and by the delayed checks, and stacking transports,
       relays and transports on top of each other just makes a mess. */
    if (tab.ladderAt && Date.now() - tab.ladderAt < 3000) return true;
    tab.ladderAt = Date.now();

    const why = describeTrace(trace);

    /* Already chasing a blocked site across relays and this one failed too:
       stop and hand the choice back instead of probing the whole preset list. */
    if ((tab.blockedRelays?.length || 0) >= 2) {
      statusText.textContent = "site unreachable";
      statusDot.style.color = "var(--danger)";
      showNotice(
        "The site is not answering through these relays",
        "Every relay tried so far was refused or unreachable. Pick another relay by hand, or retry once the network settles.",
        [
          { label: "Relay settings", onClick: () => toggleWispPanel() },
          { label: "Retry", onClick: () => { tab.blockedRelays = []; tab.transportSwitched = false; tab.ladderAt = 0; if (tab.url) navigate(tab.url, tab); } },
        ],
      );
      return true;
    }

    const other = transportId === "curl" ? "epoxy" : "curl";
    const nextRelay = WISP_PRESETS.map((preset) => preset.url).find((url) => url !== wispUrl);
    const plan = !tab.transportSwitched
      ? `retrying on the ${TRANSPORTS[other].label} transport`
      : nextRelay && !tab.rotated
        ? `rotating to ${hostOf(nextRelay)}`
        : "pick another relay from the toolbar";

    statusText.textContent = `proxy error: ${why}`;
    statusDot.style.color = "var(--danger)";
    desktop.toasts.error("That page did not load", `${why} — ${plan}.`);

    /* Otherwise retry once on the other transport: HTTP/2 resets are an epoxy
       problem, TLS oddities are a curl one. */
    if (!tab.transportSwitched) {
      tab.transportSwitched = true;
      transportId = other;
      installedWisp = null;
      relayVerified = null;
      saveSettings({ wispTransport: other });
      setTimeout(() => {
        if (tab.url) navigate(tab.url, tab);
      }, 800);
      return true;
    }

    /* Both transports failed — a throttled or flaky relay is the last suspect. */
    if (nextRelay && !tab.rotated) {
      tab.rotated = true;
      wispUrl = nextRelay;
      installedWisp = null;
      relayVerified = null;
      saveSettings({ wispUrl: nextRelay });
      setTimeout(() => {
        if (tab.url) navigate(tab.url, tab);
      }, 800);
    }
    return true;
  }


  async function navigate(target, tab = tabs.find((item) => item.id === activeId)) {
    if (!tab) tab = newTab();
    let url = normalizeTarget(target, searchEngine);
    if (!url) return;

    const isProxy = /^https?:/i.test(url);

    if (!isProxy) {
      tab.url = url;
      tab.title = url;
      tab.home = false;
      tab.history = tab.history.slice(0, tab.index + 1);
      tab.history.push(url);
      tab.index = tab.history.length - 1;
      if (tab.frame) {
        tab.frame.remove();
        tab.frame = null;
      }
      clearViewportExcept(tab);
      renderTabStrip();
      showTab(tab);
      return;
    }

    if (tab.homePage) {
      tab.homePage.remove();
      tab.homePage = null;
    }

    statusText.textContent = "connecting relay…";
    statusDot.style.color = "var(--warn)";

    /* Mid-recovery for a blocked site, the relay was just chosen on purpose:
       do not spend a minute probing the whole preset list again. */
    if (!relayVerified && !tab.blockedRelays?.length) {
      const found = await findWorkingRelay(wispUrl, (text) => {
        statusText.textContent = text;
      });
      if (found) {
        relayVerified = found.url;
        if (found.url !== wispUrl) {
          wispUrl = found.url;
          desktop.wispState = { connected: true, url: found.url };
          saveSettings({ wispUrl: found.url });
          desktop.toasts.info("Switched relay", `${hostOf(found.url)} answered in ${found.ms} ms.`);
        } else {
          desktop.wispState = { connected: true, url: found.url };
        }
        statusRight.textContent = `relay ${hostOf(found.url)}`;
        shieldChip.lastChild.textContent = hostOf(found.url);
      } else {
        /* Nothing answered the WebSocket probe. Some relays only accept their
           own subprotocol, so try anyway and let the frame report the truth. */
        desktop.toasts.warn(
          "No relay answered",
          "Every known wisp server refused the handshake from this network. Trying anyway — pick another relay from the toolbar if the page stays blank.",
        );
      }
    }

    try {
      const transport = await installTransport(wispUrl, transportId);
      statusRight.textContent = `${transport.label} · ${WISP_PRESETS.length} relays known`;
    } catch (error) {
      statusText.textContent = `relay failed: ${error.message}`;
      statusDot.style.color = "var(--danger)";
      desktop.toasts.error("Relay unreachable", `${hostOf(wispUrl)} — pick another wisp server in the toolbar.`);
      return;
    }

    let controller;
    try {
      controller = await getController();
    } catch (error) {
      statusText.textContent = "proxy engine failed";
      statusDot.style.color = "var(--danger)";
      desktop.toasts.error("Proxy engine failed", error.message);
      return;
    }

    if (!tab.frame) {
      const frame = h("iframe", { title: "Veltriax", allow: "clipboard-write; fullscreen" });
      tab.frame = frame;
      viewport.append(frame);
      frame.addEventListener("load", () => {
        if (!tab.frame || !frame.contentWindow) return;
        try {
          const href = frame.contentWindow.location.href;
          if (!href.startsWith(location.origin + PROXY_PREFIX)) return;
          const decoded = controller.decodeUrl(href);
          if (decoded && decoded !== tab.url) {
            tab.url = decoded;
            if (tab.id === activeId) omni.value = decoded;
            updateNavState(tab);
          }
          if (!tab.loading) {
            /* The frame is same-origin, so the page's own window can be told where
           it is meant to be before anything else touches it. */
        applyLocationTo(frame.contentWindow);
        const title = frame.contentDocument?.title;
            if (title) {
              tab.title = title;
              renderTabStrip();
            }
          }
        } catch {
          /* cross-origin while redirecting */
        }
        tab.loading = false;
        /* Scramjet draws its own failure page and fills the reason in after its
           scripts run, so check now and once more a beat later. */
        if (!checkProxyError(tab)) {
          if (blockedPage(tab)) {
            handleBlockedPage(tab);
          } else {
            statusText.textContent = "loaded";
            statusDot.style.color = "var(--ok)";
            dismissNotice();
          }
        }
        /* Slow pages draw their block notice after load; look again. */
        for (const delay of [500, 1600]) {
          setTimeout(() => {
            if (tab.frame !== frame) return;
            if (checkProxyError(tab)) {
              statusDot.style.color = "var(--danger)";
              return;
            }
            if (blockedPage(tab)) handleBlockedPage(tab);
          }, delay);
        }
        /* Drop cookies for sites that opted out, right after the page runs. */
        enforceCookiePolicy().then((removed) => {
          if (removed) console.info(`Veltrion: dropped ${removed} cookie(s) for sites with cookies off`);
        });
      });
    }

    for (const item of tabs) if (item.frame) item.frame.style.display = item.frame === tab.frame ? "block" : "none";

    tab.loading = true;
    tab.url = url;
    tab.title = prettyUrl(url).replace(/^https?:\/\//, "").slice(0, 46);
    tab.home = false;
    tab.history = tab.history.slice(0, tab.index + 1);
    tab.history.push(url);
    tab.index = tab.history.length - 1;

    try {
      tab.frame.src = controller.encodeUrl(url);
    } catch (error) {
      tab.frame.src = `${PROXY_PREFIX}${encodeURIComponent(url)}`;
    }

    omni.value = url;
    viewport.dataset.state = "browsing";
    renderTabStrip();
    updateNavState(tab);

    browsing.unshift({ url, title: tab.title, at: Date.now() });
    browsing = browsing.slice(0, 120);
    saveJSON("veltrion.history", browsing);

    statusText.textContent = `relaying via ${new URL(wispUrl).host}`;
    statusDot.style.color = "var(--accent)";
  }

  function clearViewportExcept(tab) {
    for (const item of tabs) {
      if (item !== tab && item.frame) item.frame.remove();
      if (item !== tab && item.homePage) item.homePage.remove();
      if (item !== tab) {
        item.frame = null;
        item.homePage = null;
      }
    }
  }

  function go(delta) {
    const tab = tabs.find((item) => item.id === activeId);
    if (!tab || tab.index < 0) return;
    const next = tab.index + delta;
    if (next < 0 || next >= tab.history.length) return;
    const url = tab.history[next];
    tab.index = next - 1; // navigate() re-pushes
    navigate(url, tab);
  }

  function reload() {
    const tab = tabs.find((item) => item.id === activeId);
    if (!tab) return;
    if (!tab.url) {
      tab.homePage?.remove();
      tab.homePage = null;
      renderNewTab(tab);
      return;
    }
    navigate(tab.url, tab);
  }

  omni.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      navigate(omni.value);
      omni.blur();
    }
    if (event.key === "Escape") omni.blur();
  });

  /* ------------------------------------------------------------ panels --- */
  let wispPanel = null;

  function closeWispPanel() {
    wispPanel?.remove();
    wispPanel = null;
  }

  /* ---------------------------------------------------------- location --- */
  function activeLocation() {
    return matchLocationApis ? locationById(exitLocationId) : null;
  }

  function applyLocationTo(win) {
    const location = activeLocation();
    if (!location || !win) return;
    try {
      installLocationHooks(win, location);
    } catch {
      /* a page that replaces its own window object is simply left alone */
    }
  }

  let locationPanel = null;

  function closeLocationPanel() {
    locationPanel?.remove();
    locationPanel = null;
  }

  function toggleLocationPanel() {
    if (locationPanel) {
      closeLocationPanel();
      return;
    }
    closeWispPanel();
    closeSitePanel();

    const hint = h(
      "div",
      { class: "hint", style: { marginBottom: "10px" } },
      "Traffic leaves from the wisp relay's address; the browser's own GPS and clock answer for the same place. Both can be changed here.",
    );

    const matchLine = h(
      "label",
      { class: "checkline", style: { marginBottom: "10px" } },
      h("input", {
        type: "checkbox",
        checked: matchLocationApis,
        onchange: (event) => {
          matchLocationApis = event.target.checked;
          saveSettings({ matchLocationApis });
          renderLocationChip();
          refreshTabs();
          selection.render();
          if (!matchLocationApis && locationById(exitLocationId)) {
            desktop.toasts.info(
              "Location left to the machine",
              "Open pages keep the answer they already got — reload a page to drop the override.",
            );
          }
        },
      }),
      h("span", {}, "Match timezone and GPS to this location"),
    );

    const choose = (id) => {
      exitLocationId = id;
      saveSettings({ exitLocation: id });
      renderLocationChip();
      refreshTabs();
      selection.render();
      const location = locationById(id);
      desktop.toasts.info(
        location ? `You appear to be in ${location.city}` : "Location left alone",
        location
          ? `Pages get ${zoneLabel(location)} and ${location.lat.toFixed(2)}, ${location.lon.toFixed(2)}. The relay decides the network address.`
          : "Pages see the machine's own timezone and position. The relay still decides the network address.",
      );
    };

    function refreshTabs() {
      for (const tab of tabs) applyLocationTo(tab.frame?.contentWindow);
    }

    const selection = {
      render() {
        list.replaceChildren(
          h(
            "button",
            {
              class: `wisp-option${exitLocationId ? "" : " active"}`,
              type: "button",
              onclick: () => choose(""),
            },
            icon(exitLocationId ? "globe" : "check"),
            h("span", { class: "grow" }, "No change"),
            h("span", { class: "lat" }, "this machine"),
          ),
          ...LOCATIONS.map((location) =>
            h(
              "button",
              {
                class: `wisp-option${exitLocationId === location.id ? " active" : ""}`,
                type: "button",
                onclick: () => choose(location.id),
              },
              icon(exitLocationId === location.id ? "check" : "globe"),
              h("span", { class: "grow" }, location.city),
              h("span", { class: "lat" }, `${zoneLabel(location)}`),
            ),
          ),
        );
      },
    };

    const list = h("div", { class: "stack", style: { gap: "2px", maxHeight: "220px", overflow: "auto" } });
    selection.render();

    locationPanel = h(
      "div",
      { class: "wisp-panel" },
      h(
        "div",
        { class: "row between", style: { marginBottom: "10px" } },
        h("b", { style: { fontSize: "12.5px" } }, "Exit location"),
        h("button", { class: "icon-btn", type: "button", onclick: closeLocationPanel, "aria-label": "Close" }, icon("close")),
      ),
      hint,
      matchLine,
      h("div", { class: "wisp-label" }, "Appear to be in"),
      list,
      h(
        "div",
        { class: "row", style: { gap: "6px", marginTop: "12px" } },
        h(
          "button",
          { class: "btn small", type: "button", onclick: () => { closeLocationPanel(); toggleWispPanel(); } },
          icon("globe"),
          "Relay settings",
        ),
        h("span", { class: "hint", style: { fontSize: "10.5px" } }, `relay ${hostOf(wispUrl)}`),
      ),
    );
    bar.after(locationPanel);
  }

  async function toggleWispPanel() {
    if (wispPanel) {
      closeWispPanel();
      return;
    }
    closeLocationPanel();
    const customInput = h("input", { class: "input", placeholder: "wss://your-relay.example/wisp/", value: wispUrl });
    const status = h("div", { class: "hint" }, "Pick a relay, or host your own with wisp-js.");

    const apply = async (url) => {
      wispUrl = url;
      installedWisp = null;
      saveSettings({ wispUrl: url });
      desktop.wispState = { connected: true, url };
      status.textContent = `probing ${url}…`;
      status.className = "hint";
      const result = await probeWisp(url);
      latency.set(url, result);
      if (result.ok) {
        relayVerified = url;
        status.textContent = `reachable · ${result.ms} ms`;
        status.className = "hint";
        statusDot.style.color = "var(--ok)";
        statusText.textContent = `relay ${new URL(url).host}`;
        desktop.toasts.success("Relay selected", `${new URL(url).host} answered in ${result.ms} ms`);
        setTimeout(closeWispPanel, 700);
      } else {
        status.textContent = "no handshake — the relay may block your network, or be offline. You can still try browsing.";
        status.className = "hint";
        statusDot.style.color = "var(--danger)";
      }
      renderOptions();
    };

    const transportHost = h("div", { class: "wisp-transports" });

    function renderTransports() {
      transportHost.replaceChildren(
        ...Object.values(TRANSPORTS).map((item) =>
          h(
            "button",
            {
              class: `wisp-transport${transportId === item.id ? " active" : ""}`,
              type: "button",
              title: item.blurb,
              onclick: () => {
                transportId = item.id;
                installedWisp = null;
                relayVerified = null;
                saveSettings({ wispTransport: item.id });
                renderTransportNote();
                renderTransports();
              },
            },
            h("b", {}, item.label),
            h("span", {}, item.note),
          ),
        ),
      );
    }

    const transportNote = h("div", { class: "hint", style: { marginBottom: "8px" } });
    function renderTransportNote() {
      transportNote.textContent = TRANSPORTS[transportId].blurb;
    }
    renderTransports();
    renderTransportNote();

    const optionsHost = h("div", { class: "stack", style: { gap: "2px" } });
    const latency = new Map();

    function renderOptions() {
      optionsHost.replaceChildren(
        ...WISP_PRESETS.map((preset) => {
          const probe = latency.get(preset.url);
          const badge = probe ? (probe.ok ? `${probe.ms} ms` : "offline") : preset.note.split(" · ")[0];
          return h(
            "button",
            {
              class: `wisp-option${wispUrl === preset.url ? " active" : ""}${probe && !probe.ok ? " is-down" : ""}`,
              type: "button",
              onclick: () => apply(preset.url),
            },
            icon(wispUrl === preset.url ? "check" : "globe"),
            h("span", { class: "grow", style: { fontFamily: "var(--mono)", fontSize: "10.5px" } }, preset.url.replace("wss://", "")),
            h("span", { class: "lat" }, badge),
          );
        }),
      );
    }

    const testAllBtn = h(
      "button",
      { class: "btn small", type: "button", style: { marginBottom: "8px" } },
      icon("refresh"),
      "Test every relay",
    );
    testAllBtn.addEventListener("click", async () => {
      testAllBtn.disabled = true;
      for (const preset of WISP_PRESETS) {
        status.textContent = `probing ${hostOf(preset.url)}…`;
        latency.set(preset.url, await probeWisp(preset.url, 3000));
        renderOptions();
      }
      const up = [...latency.values()].filter((item) => item.ok).length;
      status.textContent = up
        ? `${up} of ${WISP_PRESETS.length} relays answered — pick the fastest.`
        : "No relay answered from this network. Hosting your own wisp server is the reliable fix.";
      testAllBtn.disabled = false;
    });
    renderOptions();

    wispPanel = h(
      "div",
      { class: "wisp-panel" },
      h(
        "div",
        { class: "row between", style: { marginBottom: "10px" } },
        h("b", { style: { fontSize: "12.5px" } }, "Wisp relay"),
        h("button", { class: "icon-btn", type: "button", onclick: closeWispPanel, "aria-label": "Close" }, icon("close")),
      ),
      h("div", { class: "hint", style: { marginBottom: "10px" } }, "The relay is the only server that sees your traffic. Pick one, or self-host wisp-js for full control."),
      h("div", { class: "wisp-label" }, "Transport"),
      transportHost,
      transportNote,
      h("div", { class: "wisp-label" }, "Relay"),
      optionsHost,
      h(
        "div",
        { class: "row", style: { gap: "6px", marginTop: "10px" } },
        customInput,
        h("button", { class: "btn small", type: "button", onclick: () => apply(customInput.value.trim()) }, "Use"),
      ),
      h(
        "div",
        { class: "row", style: { gap: "6px", marginTop: "10px" } },
        h(
          "button",
          {
            class: "btn small",
            type: "button",
            onclick: async () => {
              status.textContent = "probing every relay…";
              const found = await findWorkingRelay(wispUrl, (text) => {
                status.textContent = text;
              });
              if (!found) {
                status.textContent = "none of the relays answered from this network.";
                return;
              }
              latency.set(found.url, found.probe);
              relayVerified = found.url;
              status.textContent = `auto-selected ${hostOf(found.url)} (${found.ms} ms)`;
              await apply(found.url);
            },
          },
          icon("scan"),
          "Auto-select fastest",
        ),
        testAllBtn,
      ),
      status,
    );
    body.append(wispPanel);
  }

  /* ------------------------------------------------------------ site panel --- */
  function activeHost() {
    const tab = tabs.find((item) => item.id === activeId);
    if (!tab?.url) return null;
    try {
      return new URL(tab.url).hostname;
    } catch {
      return null;
    }
  }

  function toggleSitePanel() {
    if (sitePanel) {
      closeSitePanel();
      return;
    }
    closeLocationPanel();
    const host = activeHost();
    if (!host) {
      desktop.toasts.info("No site yet", "Open a page first, then you can set cookies for it.");
      return;
    }

    const content = h("div", { class: "stack", style: { gap: "10px" } });
    const counter = h("div", { class: "hint" }, "checking…");

    const toggleRow = (label, description, value, onChange) => {
      const state = h("span", { class: `chip${value ? " accent" : ""}` }, value ? "on" : "off");
      const button = h(
        "button",
        {
          class: "site-row",
          type: "button",
          onclick: () => {
            const next = !value;
            value = next;
            state.textContent = next ? "on" : "off";
            state.className = `chip${next ? " accent" : ""}`;
            onChange(next);
          },
        },
        h("div", { class: "grow" }, h("b", {}, label), h("div", { class: "hint" }, description)),
        state,
      );
      return h("div", { class: "site-toggle" }, button);
    };

    const prefs = sitePref(host);
    const key = siteKey(host);

    const refresh = async () => {
      try {
        const count = await cookies.countForHost(key);
        counter.textContent = count
          ? `${count} cookie(s) stored for ${key}.`
          : `No cookies stored for ${key}.`;
      } catch {
        counter.textContent = "Could not read the cookie jar.";
      }
    };

    const clearBtn = h(
      "button",
      { class: "btn small", type: "button" },
      icon("trash"),
      "Clear cookies",
    );
    clearBtn.addEventListener("click", async () => {
      const removed = await cookies.clearHost(key);
      desktop.toasts.info(removed ? "Cookies cleared" : "Nothing to clear", removed ? `${removed} cookie(s) removed for ${key}.` : key);
      await refresh();
      reload();
    });

    content.append(
      toggleRow(
        "Allow cookies on this site",
        "Sign-ins and preferences survive reloads while this is on. Turn it off and the jar is emptied for this site after every page load.",
        prefs.cookies,
        async (next) => {
          setSitePref(host, { cookies: next });
          if (!next) {
            const removed = await cookies.clearHost(key);
            desktop.toasts.warn("Cookies off for this site", `${removed} cookie(s) dropped. Pages will forget you here.`);
          } else {
            desktop.toasts.success("Cookies on", `${key} can store cookies again.`);
          }
          await refresh();
        },
      ),
      counter,
      h("div", { class: "row", style: { gap: "8px" } }, clearBtn),
    );

    sitePanel = h(
      "div",
      { class: "wisp-panel site-panel" },
      h(
        "div",
        { class: "row between", style: { marginBottom: "10px" } },
        h("b", { style: { fontSize: "12.5px" } }, host),
        h("button", { class: "icon-btn", type: "button", onclick: closeSitePanel, "aria-label": "Close" }, icon("close")),
      ),
      content,
    );
    body.append(sitePanel);
    refresh();
    /* The worker writes the jar a beat after the page runs. */
    setTimeout(refresh, 700);
  }

  function closeSitePanel() {
    sitePanel?.remove();
    sitePanel = null;
  }

  function openMenu(event) {
    const x = event.clientX - 180;
    const y = event.clientY + 12;
    import("../shell/menu.js").then(({ showMenu }) => {
      showMenu(x, y, [
        { label: "New tab", icon: "plus", shortcut: "Ctrl+T", onClick: () => newTab() },
        { label: "Reload", icon: "refresh", onClick: () => reload() },
        { separator: true },
        {
          label: "Search engine…",
          icon: "search",
          onClick: () => {
            const next = Object.keys(SEARCH).find((key) => key !== searchEngine) || "duckduckgo";
            searchEngine = searchEngine === "duckduckgo" ? "google" : "duckduckgo";
            saveSettings({ searchEngine });
            desktop.toasts.info("Search engine", SEARCH[searchEngine].label);
          },
        },
        { label: "Relay settings", icon: "globe", onClick: () => toggleWispPanel() },
        { label: "Site settings (cookies)", icon: "shield", onClick: () => toggleSitePanel() },
        { label: "History", icon: "history", onClick: () => showHistory() },
        { label: "Bookmarks", icon: "star", onClick: () => showBookmarks() },
        { separator: true },
        {
          label: "Open current page in a real tab",
          icon: "external",
          onClick: () => {
            const tab = tabs.find((item) => item.id === activeId);
            if (tab?.url) window.open(tab.url, "_blank", "noopener");
            else desktop.toasts.info("Nothing to open", "Load a page first.");
          },
        },
        {
          label: "Clear history",
          icon: "trash",
          danger: true,
          onClick: () => {
            browsing = [];
            saveJSON("veltrion.history", browsing);
            desktop.toasts.info("History cleared", "Browsing history deleted.");
          },
        },
      ]);
    });
  }

  function showHistory() {
    const win = desktop.wm.open({ key: "browser-history", title: "History", icon: "history", width: 520, height: 480 });
    const list = h("div", { class: "installed-list", style: { padding: "14px" } });
    if (!browsing.length) list.append(h("div", { class: "empty-state" }, icon("history"), h("div", {}, "Nothing here yet")));
    else
      list.replaceChildren(
        ...browsing.slice(0, 60).map((entry) =>
          h(
            "button",
            { class: "installed-item", type: "button", style: { textAlign: "left" }, onclick: () => { navigate(entry.url); win.close(); } },
            h("span", { class: "app-icon", style: { "--app-color": "var(--accent-2)" } }, icon("globe")),
            h("div", { class: "meta" }, h("b", {}, entry.title || entry.url), h("span", {}, entry.url)),
          ),
        ),
      );
    win.body.append(list);
  }

  function showBookmarks() {
    const win = desktop.wm.open({ key: "browser-bookmarks", title: "Bookmarks", icon: "star", width: 520, height: 420 });
    const list = h("div", { class: "installed-list", style: { padding: "14px" } });
    if (!bookmarks.length) list.append(h("div", { class: "empty-state" }, icon("star"), h("div", {}, "No bookmarks yet — press the star in the address bar")));
    else
      list.replaceChildren(
        ...bookmarks.map((entry) =>
          h(
            "div",
            { class: "installed-item" },
            h("span", { class: "app-icon", style: { "--app-color": "var(--warn)" } }, icon("star")),
            h(
              "button",
              { class: "meta", type: "button", style: { textAlign: "left" }, onclick: () => { navigate(entry.url); win.close(); } },
              h("b", {}, entry.title || entry.url),
              h("span", {}, entry.url),
            ),
            h(
              "button",
              {
                class: "icon-btn",
                type: "button",
                title: "Remove",
                onclick: (event) => {
                  bookmarks = bookmarks.filter((item) => item.url !== entry.url);
                  saveJSON("veltrion.bookmarks", bookmarks);
                  event.currentTarget.closest(".installed-item").remove();
                },
              },
              icon("trash"),
            ),
          ),
        ),
      );
    win.body.append(list);
  }

  function toggleBookmark() {
    const tab = tabs.find((item) => item.id === activeId);
    if (!tab?.url) {
      desktop.toasts.info("Nothing to bookmark", "Open a page first.");
      return;
    }
    const existing = bookmarks.findIndex((item) => item.url === tab.url);
    if (existing >= 0) {
      bookmarks.splice(existing, 1);
      desktop.toasts.info("Bookmark removed", tab.title);
    } else {
      bookmarks.unshift({ url: tab.url, title: tab.title, at: Date.now() });
      desktop.toasts.success("Bookmarked", tab.title);
    }
    saveJSON("veltrion.bookmarks", bookmarks);
    updateNavState(tab);
  }

  /* ----------------------------------------------------------- shortcuts --- */
  const onKey = (event) => {
    const meta = event.metaKey || event.ctrlKey;
    if (!body.isConnected) return;
    if (meta && event.key.toLowerCase() === "l") {
      event.preventDefault();
      omni.focus();
      omni.select();
    }
    if (meta && event.key.toLowerCase() === "t") {
      event.preventDefault();
      newTab();
    }
    if (meta && event.key.toLowerCase() === "r") {
      event.preventDefault();
      reload();
    }
  };
  window.addEventListener("keydown", onKey);

  /* ---------------------------------------------------------------- init --- */
  newTab(args?.url ? args.url : null);
  win.setTitle("Veltriax");
  statusText.textContent = "relay idle";
  starBtn.style.color = "";

  /* Global policy: sessions that ask not to remember cookies start empty. */
  if (getSettings().keepCookies === false) {
    cookies
      .clearAll()
      .then((removed) => {
        if (removed) desktop.toasts.info("Cookies cleared", `${removed} stored cookie(s) removed — “Remember cookies” is off.`);
      })
      .catch(() => {});
  }

  /* Warm the engine and the transport so the first click does not pay for it. */
  setTimeout(() => {
    installTransport(wispUrl, transportId).catch(() => {});
    getController().catch((error) => console.warn("Veltrion: proxy engine warm-up failed", error));
  }, 350);

  return () => {
    window.removeEventListener("keydown", onKey);
    try {
      navigator.serviceWorker?.removeEventListener("message", onProxyMessage);
    } catch {
      /* ignore */
    }
  };
}
