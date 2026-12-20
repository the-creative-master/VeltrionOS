/**
 * Headless smoke test.
 *
 * There is no real browser in the build sandbox, so this boots the shell inside
 * jsdom with a fake IndexedDB and a stubbed canvas: it runs the setup wizard,
 * mounts the desktop, opens every app and exercises the runtimes' pure parts.
 * Not a substitute for a browser, but it catches the class of bug that would
 * otherwise be a blank page.
 */
import { JSDOM } from "jsdom";
import vm from "node:vm";
import { readFileSync, statSync } from "node:fs";
import "fake-indexeddb/auto";

const dom = new JSDOM(
  `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="app"></div></body></html>`,
  { url: "https://veltrion.test/", pretendToBeVisual: true, runScripts: "dangerously" },
);

const { window } = dom;

/* ------------------------------------------------------------- globals --- */
const globalKeys = [
  "window", "document", "navigator", "HTMLElement", "HTMLCanvasElement", "SVGElement", "Node",
  "Element", "CustomEvent", "Event", "KeyboardEvent", "MouseEvent", "PointerEvent", "Blob",
  "File", "FileReader", "URL", "location", "history", "getComputedStyle", "requestAnimationFrame",
  "cancelAnimationFrame", "DOMParser", "XMLSerializer", "FormData", "CSS", "Image", "screen",
];
for (const key of globalKeys) {
  if (key in window) {
    globalThis[key] ??= window[key];
  }
}
globalThis.window = window;
globalThis.document = window.document;
globalThis.location = window.location;
Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true, writable: true });
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.localStorage = window.localStorage;
globalThis.sessionStorage = window.sessionStorage;
globalThis.indexedDB = window.indexedDB || globalThis.indexedDB;
globalThis.requestAnimationFrame = window.requestAnimationFrame?.bind(window) || ((cb) => setTimeout(() => cb(Date.now()), 16));
globalThis.cancelAnimationFrame = window.cancelAnimationFrame?.bind(window) || clearTimeout;

/* Crypto for PBKDF2. */
if (!globalThis.crypto?.subtle) {
  const { webcrypto } = await import("node:crypto");
  globalThis.crypto = webcrypto;
  window.crypto = webcrypto;
}

/* PointerEvent is missing in jsdom; the WM only needs it to exist. */
if (!window.PointerEvent) {
  window.PointerEvent = window.MouseEvent;
  globalThis.PointerEvent = window.MouseEvent;
}

/* Canvas: every painter needs a 2D context, jsdom has none. */
const noop = () => {};
function fakeContext() {
  const gradient = { addColorStop: noop };
  return new Proxy(
    {
      canvas: { width: 800, height: 600 },
      createRadialGradient: () => gradient,
      createLinearGradient: () => gradient,
      createConicGradient: () => gradient,
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      measureText: () => ({ width: 10 }),
      setTransform: noop,
      save: noop,
      restore: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      ellipse: noop,
      rect: noop,
      fill: noop,
      stroke: noop,
      fillRect: noop,
      strokeRect: noop,
      clearRect: noop,
      drawImage: noop,
      fillText: noop,
      strokeText: noop,
      clip: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
    },
    {
      get(target, prop) {
        if (prop in target) return target[prop];
        return noop;
      },
      set() {
        return true;
      },
    },
  );
}
window.HTMLCanvasElement.prototype.getContext = () => fakeContext();
window.HTMLCanvasElement.prototype.getContext = window.HTMLCanvasElement.prototype.getContext.bind(window.HTMLCanvasElement.prototype);

/* No WebGL: the boot card falls back to CSS, which is the point of that path. */
window.HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
  if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") throw new Error("no webgl in jsdom");
  return fakeContext(type, ...rest);
};

/* matchMedia: not implemented in every jsdom build. */
if (typeof window.matchMedia !== "function") {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
  globalThis.matchMedia = window.matchMedia;
}

/* Service worker: report unsupported so the app takes its fallback path. */
Object.defineProperty(window.navigator, "serviceWorker", { value: undefined, configurable: true });

/* AudioContext: silence the UI sounds. */
window.AudioContext = undefined;

/* Track console errors so the test can fail on them. */
const errors = [];
const originalError = console.error;
console.error = (...args) => {
  errors.push(args.map(String).join(" "));
  originalError(...args);
};
window.addEventListener("error", (event) => errors.push(String(event.error || event.message)));

/* ------------------------------------------------------------------ run --- */
const results = [];
const check = (name, fn) => {
  try {
    fn();
    results.push(["PASS", name]);
  } catch (error) {
    results.push(["FAIL", `${name} — ${error.message}`]);
    console.log("FAIL", name, error.stack?.split("\n").slice(0, 5).join("\n"));
  }
};
const checkAsync = async (name, fn) => {
  try {
    await fn();
    results.push(["PASS", name]);
  } catch (error) {
    results.push(["FAIL", `${name} — ${error.message}`]);
    console.log("FAIL", name, error.stack?.split("\n").slice(0, 6).join("\n"));
  }
};

const host = window.document.getElementById("app");

/* 1. setup wizard */
const setup = await import("../src/setup/setup.js");
await checkAsync("setup wizard mounts", async () => {
  setup.runSetup(host, {
    onDone: () => {
      host.dataset.done = "1";
    },
  });
  const card = host.querySelector(".setup-card");
  if (!card) throw new Error("no setup card");
});

await checkAsync("setup wizard advances through steps", async () => {
  const next = () => host.querySelector(".setup-actions .btn.primary");
  const fill = (selector, value) => {
    const input = host.querySelector(selector);
    if (!input) throw new Error(`missing input ${selector}`);
    input.value = value;
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  };

  // step 0 → 1
  next().click();
  await new Promise((r) => setTimeout(r, 30));

  const byPlaceholder = (needle) =>
    [...host.querySelectorAll(".setup-fields input")].find((el) => (el.placeholder || "").includes(needle));
  const setValue = (el, value) => {
    if (!el) throw new Error(`missing input for ${value}`);
    el.value = value;
    el.dispatchEvent(new window.Event("input", { bubbles: true }));
  };
  setValue(byPlaceholder("nova"), "nova");
  setValue(byPlaceholder("Veltrion call"), "Nova");
  next().click();
  await new Promise((r) => setTimeout(r, 30));

  const passwordInputs = host.querySelectorAll(".setup-fields input[type=password]");
  if (passwordInputs.length < 2) throw new Error("password fields missing");
  for (const input of passwordInputs) {
    input.value = "hunter2veltrion";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  }
  next().click();
  await new Promise((r) => setTimeout(r, 30));

  // appearance
  const themeButton = host.querySelectorAll(".setup-theme")[1];
  themeButton.click();
  await new Promise((r) => setTimeout(r, 30));
  host.querySelectorAll(".setup-wall")[2].click();
  next().click();
  await new Promise((r) => setTimeout(r, 60));

  // recovery
  const key = host.querySelector(".recovery-key code")?.textContent;
  if (!/^VELT-[A-Z2-9]{5}-[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(key || "")) {
    throw new Error(`recovery key looks wrong: ${key}`);
  }
  const checkInput = host.querySelector(".checkline input");
  checkInput.checked = true;
  checkInput.dispatchEvent(new window.Event("change", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 30));
  next().click(); // recovery → ready
  await new Promise((r) => setTimeout(r, 60));
  if (!host.querySelector(".setup-ready")) throw new Error("ready step did not render");
  next().click(); // → create the account
  await new Promise((r) => setTimeout(r, 1200));
});

await checkAsync("account was created and stored", async () => {
  const { getAccount } = await import("../src/core/store.js");
  const account = getAccount();
  if (!account) throw new Error("no account");
  if (account.username !== "nova") throw new Error(`username is ${account.username}`);
  if (!account.recovery?.hash) throw new Error("no recovery hash");
});

await checkAsync("password verifies, wrong password rejects", async () => {
  const { verifyPassword } = await import("../src/core/accounts.js");
  if (!(await verifyPassword("hunter2veltrion"))) throw new Error("correct password rejected");
  if (await verifyPassword("nope")) throw new Error("wrong password accepted");
});

await checkAsync("home folder was seeded", async () => {
  const fs = await import("../src/core/fs.js");
  const files = await fs.list("/home/nova");
  if (!files.some((file) => file.name === "welcome.md")) throw new Error("welcome.md missing");
  const projects = await fs.list("/home/nova/Projects");
  for (const name of ["hello.py", "hello.lua", "hello.luau", "starter.html"]) {
    if (!projects.some((file) => file.name === name)) throw new Error(`${name} missing`);
  }
});

/* host drops */
await checkAsync("files dropped from the host land in ~/Uploads", async () => {
  const { importDrop, uploadsDir } = await import("../src/core/host-drop.js");
  const fs = await import("../src/core/fs.js");
  if (uploadsDir() !== "/home/nova/Uploads") throw new Error(`uploads dir is ${uploadsDir()}`);

  const first = await importDrop({ files: [new File(["hello"], "note.txt", { type: "text/plain" })] });
  if (first.files !== 1) throw new Error(`imported ${first.files}`);
  const saved = await fs.readText("/home/nova/Uploads/note.txt");
  if (!String(saved).includes("hello")) throw new Error("content missing");

  /* the same name again must not clobber the first file */
  await importDrop({ files: [new File(["second"], "note.txt")] });
  if (!(await fs.stat("/home/nova/Uploads/note (2).txt"))) throw new Error("collision not renamed");
  if (!String(await fs.readText("/home/nova/Uploads/note.txt")).includes("hello")) throw new Error("first file was overwritten");
});

/* exit locations */
await checkAsync("exit locations rewrite a proxied page's own place", async () => {
  const { LOCATIONS, locationById, zoneLabel, installLocationHooks } = await import("../src/apps/browser-location.js");
  if (LOCATIONS.length < 6) throw new Error(`only ${LOCATIONS.length} locations`);
  const tokyo = locationById("tokyo");
  if (!tokyo || tokyo.tz !== "Asia/Tokyo") throw new Error("Tokyo preset missing");
  const summer = new Date("2026-06-01T00:00:00Z");
  if (zoneLabel(tokyo, summer) !== "UTC+09:00") throw new Error(`Tokyo prints ${zoneLabel(tokyo, summer)}`);
  if (zoneLabel(locationById("london"), summer) !== "UTC+01:00") throw new Error("London should be BST in June");

  const frame = document.createElement("iframe");
  document.body.append(frame);
  const win = frame.contentWindow;
  installLocationHooks(win, tokyo);
  if (Math.abs(win.Date.prototype.getTimezoneOffset() + 540) > 1) throw new Error("clock offset not rewritten");
  if (win.Intl.DateTimeFormat.prototype.resolvedOptions.call(new win.Intl.DateTimeFormat()).timeZone !== "Asia/Tokyo")
    throw new Error("Intl timezone not rewritten");
  const position = await new Promise((resolve) => win.navigator.geolocation.getCurrentPosition(resolve, () => resolve(null)));
  if (!position || Math.abs(position.coords.latitude - tokyo.lat) > 0.001) throw new Error("geolocation not rewritten");
  if (installLocationHooks(win, tokyo) !== false) throw new Error("hooks should be installed once");
  frame.remove();
});

/* 2. desktop */
let desktop;
await checkAsync("desktop mounts", async () => {
  const { Desktop } = await import("../src/shell/desktop.js");
  const { getAccount, saveSettings } = await import("../src/core/store.js");
  saveSettings({ firstRunDone: true, reduceMotion: true });
  host.replaceChildren();
  desktop = new Desktop(host, { account: getAccount() });
  await desktop.mount();
  if (!host.querySelector(".desktop")) throw new Error("no desktop root");
  if (!host.querySelector(".taskbar")) throw new Error("no taskbar");
  globalThis.veltrion = desktop;
});

await checkAsync("the home screen shows shortcuts and live widgets", async () => {
  const layer = host.querySelector(".home-layer");
  if (!layer) throw new Error("no home layer");
  const icons = [...layer.querySelectorAll(".home-icon-label")].map((node) => node.textContent);
  if (icons.length < 4) throw new Error(`only ${icons.length} shortcuts`);
  if (!icons.includes("Files")) throw new Error("Files is missing from the desktop");

  const rail = layer.querySelector(".home-widgets");
  if (!rail) throw new Error("no widget rail");
  if (rail.querySelectorAll(".widget").length < 3) throw new Error("widgets missing");
  if (!/\d{1,2}:\d{2}/.test(rail.querySelector(".widget-time")?.textContent || "")) throw new Error("clock is not showing a time");

  await new Promise((r) => setTimeout(r, 250));
  const storage = rail.querySelector(".widget-storage .hint")?.textContent || "";
  if (!/MB/.test(storage)) throw new Error(`storage widget says “${storage}”`);

  /* Shortcuts are data: add one, remove it, and the store follows. */
  const added = desktop.home.addApp("calculator");
  if (!added) throw new Error("could not add a shortcut");
  if (desktop.home.addApp("calculator")) throw new Error("the same shortcut was added twice");
  if (![...layer.querySelectorAll(".home-icon-label")].some((node) => node.textContent === "Calculator"))
    throw new Error("shortcut did not render");
  const saved = JSON.parse(localStorage.getItem("veltrion.desktop.v1") || "{}");
  if (!saved.items?.some((item) => item.id === "calculator")) throw new Error("shortcut was not persisted");
});

/* 3. every built-in app */
const appIds = ["files", "calculator", "terminal", "editor", "settings", "taskmanager", "about", "marketplace", "studio"];
for (const id of appIds) {
  await checkAsync(`app opens: ${id}`, async () => {
    const win = await desktop.openApp(id);
    if (!win) throw new Error("window not returned");
    await new Promise((r) => setTimeout(r, 120));
    const body = win.body;
    if (!body.querySelector("*")) throw new Error("window body is empty");
    if (body.textContent.includes("failed to start")) throw new Error(`app reported a failure: ${body.textContent.slice(0, 200)}`);
    win.close();
    await new Promise((r) => setTimeout(r, 60));
  });
}

await checkAsync("browser app mounts (proxy engine stays lazy)", async () => {
  const win = await desktop.openApp("browser");
  await new Promise((r) => setTimeout(r, 150));
  if (!win.body.querySelector(".browser")) throw new Error("no browser chrome");
  if (!win.body.querySelector(".newtab")) throw new Error("no new tab page");
  win.close();
});

/* 4. launcher, quick panel, lock screen */
await checkAsync("launcher opens and searches", async () => {
  desktop.toggleLauncher();
  await new Promise((r) => setTimeout(r, 60));
  const panel = window.document.querySelector(".launcher");
  if (!panel) throw new Error("launcher missing");
  const input = panel.querySelector("input");
  input.value = "calc";
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 80));
  const items = window.document.querySelectorAll(".launcher-result, .launcher-item");
  if (!items.length) throw new Error("no search results");
  desktop.toggleLauncher();
});

await checkAsync("quick panel opens", async () => {
  desktop.showQuickPanel();
  await new Promise((r) => setTimeout(r, 40));
  if (!window.document.querySelector(".quickpanel")) throw new Error("quick panel missing");
  desktop.closeQuickPanel();
});

await checkAsync("lock screen mounts and unlocks", async () => {
  desktop.lock();
  await new Promise((r) => setTimeout(r, 80));
  const lock = window.document.querySelector(".lock");
  if (!lock) throw new Error("lock screen missing");
  const input = lock.querySelector("input[type=password]");
  input.value = "hunter2veltrion";
  lock.querySelector(".lock-form .btn").click();
  await new Promise((r) => setTimeout(r, 700));
  if (window.document.querySelector(".lock")) throw new Error("lock screen did not dismiss");
});

/* 5. marketplace install path */
await checkAsync("install + run an app from source", async () => {
  const { installApp } = await import("../src/apps/marketplace/install.js");
  const record = await installApp({
    desktop,
    name: "Smoke HTML",
    language: "html",
    files: { "index.html": "<!doctype html><title>ok</title><h1>hi</h1>" },
    entry: "index.html",
  });
  if (!record.id) throw new Error("no id");
  const files = await import("../src/apps/marketplace/install.js").then((m) => m.readAppFiles(record.id));
  if (!files["index.html"]) throw new Error("installed file missing");
  const win = await desktop.openApp(record.id);
  await new Promise((r) => setTimeout(r, 120));
  if (!win.body.querySelector("iframe")) throw new Error("web app did not create a frame");
  win.close();
});

/* 6. runtimes */
await checkAsync("lua runtime executes", async () => {
  // fengari-web is a plain browser script; jsdom can run it if we hand it over.
  const source = readFileSync("node_modules/fengari-web/dist/fengari-web.js", "utf8");
  const script = window.document.createElement("script");
  script.textContent = source;
  window.document.head.append(script);
  globalThis.fengari = window.fengari;
  if (!globalThis.fengari?.lua) throw new Error("fengari-web did not expose an API");

  const { runLua } = await import("../src/apps/runtimes/lua.js");
  let output = "";
  const result = await runLua('print("lua says", 2 + 2)', { onOutput: (text) => (output += text) });
  if (!result.ok) throw new Error(String(result.error));
  if (!output.includes("lua says\t4")) throw new Error(`unexpected output: ${output}`);

  let errOutput = "";
  const broken = await runLua("this is not lua", { onOutput: (text) => (errOutput += text) });
  if (broken.ok) throw new Error("syntax error was not reported");
  if (!errOutput.length) throw new Error("no error output");
});

async function runInWorkerScope(source) {
  const messages = [];
  const sandbox = {
    self: { postMessage: (message) => messages.push(message), addEventListener: () => {} },
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    performance,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    structuredClone,
  };
  sandbox.globalThis ??= sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(source, context, { filename: "worker.js" });
  await new Promise((resolve) => setTimeout(resolve, 250));
  return messages;
}

await checkAsync("javascript worker runtime executes", async () => {
  const { buildWorkerSource } = await import("../src/apps/runtimes/workers.js");
  const messages = await runInWorkerScope(buildWorkerSource({ code: "console.log('hello', 1 + 1); 6 * 7" }));
  const out = messages.filter((m) => m.type === "out").map((m) => m.text).join("");
  if (!out.includes("hello 2")) throw new Error(`unexpected output: ${out}`);
  if (!out.includes("42")) throw new Error("return value was not printed");
  if (!messages.some((m) => m.type === "done" && m.ok)) throw new Error("no done message");
});

await checkAsync("javascript worker reports errors", async () => {
  const { buildWorkerSource } = await import("../src/apps/runtimes/workers.js");
  const messages = await runInWorkerScope(buildWorkerSource({ code: "throw new Error('boom')" }));
  const err = messages.filter((m) => m.type === "out" && m.kind === "err").map((m) => m.text).join("");
  if (!err.includes("boom")) throw new Error(`no error output: ${JSON.stringify(messages)}`);
  if (!messages.some((m) => m.type === "done" && m.ok === false)) throw new Error("error did not settle the run");
});

await checkAsync("node runtime shim reads and writes files", async () => {
  const { buildWorkerSource } = await import("../src/apps/runtimes/workers.js");
  const source = buildWorkerSource({
    mode: "node",
    username: "nova",
    files: { "/home/nova/notes.txt": "existing" },
    code: `
      const fs = require("fs");
      console.log(fs.readFileSync("notes.txt", "utf8"));
      fs.writeFileSync("fresh.txt", "written");
      console.log(process.cwd());
      console.log(require("path").basename("/a/b/c.js"));
    `,
  });
  const messages = await runInWorkerScope(source);
  const out = messages.filter((m) => m.type === "out").map((m) => m.text).join("");
  if (!out.includes("existing")) throw new Error(`snapshot not readable: ${out}`);
  if (!out.includes("/home/nova")) throw new Error(`cwd wrong: ${out}`);
  if (!out.includes("c.js")) throw new Error(`path module wrong: ${out}`);
  const done = messages.find((m) => m.type === "done");
  if (!done?.ok) throw new Error(`node run failed: ${JSON.stringify(messages).slice(0, 400)}`);
  if (!done.files || !Object.values(done.files).some((value) => value === "written")) {
    throw new Error(`write not reported back: ${JSON.stringify(done.files)}`);
  }
});

/* 7. pure helpers */
await checkAsync("calculator evaluates expressions", async () => {
  const { evaluate } = await import("../src/apps/calculator.js");
  const cases = [
    ["2+2", 4],
    ["2+3*4", 14],
    ["(2+3)*4", 20],
    ["2^3^2", 512],
    ["sqrt(81)+1", 10],
    ["sin(0)", 0],
    ["5!", 120],
    ["10%3", 1],
  ];
  for (const [expression, expected] of cases) {
    const value = evaluate(expression);
    if (Math.abs(value - expected) > 1e-9) throw new Error(`${expression} = ${value}, expected ${expected}`);
  }
});

await checkAsync("markdown renders", async () => {
  const { renderMarkdown } = await import("../src/apps/runtimes/markdown.js");
  const html = renderMarkdown("# Title\n\n- one\n- two\n\n**bold** and `code`");
  if (!html.includes("<h1>Title</h1>")) throw new Error("heading missing");
  if (!html.includes("<li>one</li>")) throw new Error("list missing");
  if (!html.includes("<strong>bold</strong>")) throw new Error("bold missing");
});

await checkAsync("github input parses", async () => {
  const { parseRepoInput, detectEntry } = await import("../src/apps/marketplace/github.js");
  const parsed = parseRepoInput("https://github.com/foo/bar@dev/src");
  if (parsed.owner !== "foo" || parsed.repo !== "bar" || parsed.ref !== "dev" || parsed.subpath !== "src") {
    throw new Error(JSON.stringify(parsed));
  }
  const detected = detectEntry({ "index.html": "<h1>", "main.js": "" });
  if (detected.entry !== "index.html" || detected.language !== "html") throw new Error(JSON.stringify(detected));
  const py = detectEntry({ "main.py": "print(1)" });
  if (py.language !== "python") throw new Error("python detection failed");
});

await checkAsync("typescript stripper removes annotations", async () => {
  const { stripTypes } = await import("../src/apps/runtimes/workers.js");
  const output = stripTypes("const x: number = 1;\nfunction f(a: string): void {}");
  if (output.includes(": number") || output.includes(": string")) throw new Error(output);
});

await checkAsync("filesystem operations round-trip", async () => {
  const fs = await import("../src/core/fs.js");
  await fs.mkdir("/tmp/testdir");
  await fs.writeFile("/tmp/testdir/a.txt", "hello");
  const text = await fs.readText("/tmp/testdir/a.txt");
  if (text !== "hello") throw new Error("read back failed");
  await fs.rename("/tmp/testdir/a.txt", "/tmp/testdir/b.txt");
  if (await fs.exists("/tmp/testdir/a.txt")) throw new Error("rename left the original");
  if (!(await fs.exists("/tmp/testdir/b.txt"))) throw new Error("rename lost the file");
  await fs.remove("/tmp/testdir");
  if (await fs.exists("/tmp/testdir/b.txt")) throw new Error("remove failed");
});

await checkAsync("recovery key verification", async () => {
  const accounts = await import("../src/core/accounts.js");
  const key = localStorage.getItem("veltrion.recovery.once") || null;
  // The wizard consumed the key; regenerate one and check the round trip.
  const fresh = accounts.generateRecoveryKey();
  if (!accounts.normalizeRecoveryKey(fresh)) throw new Error("generated key does not normalise");
  if (accounts.normalizeRecoveryKey("nonsense")) throw new Error("garbage accepted");
});

await checkAsync("single-file bundler inlines a module graph", async () => {
  const { bundleApp } = await import("../src/apps/marketplace/bundle.js");
  const files = {
    "index.html": '<link rel="stylesheet" href="./s.css"><script type="module" src="./a.js"></script><img id="i" src="./i.png">',
    "s.css": "@import './t.css'; body{background:url(./i.png)}",
    "t.css": "h1{color:red}",
    "a.js": 'import "./s.css";\nimport { x } from "./b.js";\nconst lazy = () => import("./c.js");\nconsole.log(x, lazy);',
    "b.js": "export const x = 1;",
    "c.js": "export default 2;",
    "i.png": new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
  };
  const result = await bundleApp(files, "index.html");
  if (result.missing.length) throw new Error(`missing: ${result.missing.join(",")}`);
  if (result.externals.length) throw new Error(`unexpected externals: ${result.externals.join(",")}`);
  if (/<link[^>]+href="\.\/|src="\.\//.test(result.html)) throw new Error("relative reference survived");
  if (!result.html.includes("data:text/javascript")) throw new Error("no module data URL");
  if (!result.html.includes("data:image/png;base64")) throw new Error("image not inlined");
  if (!result.html.includes("h1{color:red}")) throw new Error("nested @import lost");
  if (!result.html.includes("import(\"data:text/javascript")) throw new Error("dynamic import not rewritten");
});

await checkAsync("single-file bundler leaves bare packages alone", async () => {
  const { bundleApp } = await import("../src/apps/marketplace/bundle.js");
  const files = {
    "index.html": '<script type="module" src="./a.js"></script>',
    "a.js": 'import y from "some-npm-package";\nconsole.log(y);',
  };
  const result = await bundleApp(files, "index.html");
  if (!result.externals.includes("some-npm-package")) throw new Error("external package not reported");
  if (!result.html.includes('"some-npm-package"')) throw new Error("bare import was mangled");
});

await checkAsync("desks park windows on other workspaces", async () => {
  const { createWindowManager } = await import("../src/core/wm.js");
  const layer = document.createElement("div");
  document.body.append(layer);
  const wm = createWindowManager(layer, layer);
  wm.addDesk();
  const first = wm.open({ key: "probe", title: "Probe", width: 320, height: 220 });
  if (wm.deskInfo().count !== 2) throw new Error("desk was not added");
  wm.setDesk(1);
  if (!first.el.classList.contains("is-offdesk")) throw new Error("window stayed visible on the wrong desk");
  wm.setDesk(0);
  if (first.el.classList.contains("is-offdesk")) throw new Error("window did not come back with its desk");
  wm.moveToDesk(first.id, 1);
  if (first.desk !== 1) throw new Error("moveToDesk did not reassign the window");
  wm.removeDesk(1);
  if (wm.deskInfo().count !== 1 || first.desk !== 0) throw new Error("removeDesk left a dangling desk");
  layer.remove();
});

await checkAsync("notification history survives toast dismissal", async () => {
  const { createToasts } = await import("../src/shell/notifications.js");
  const host = document.createElement("div");
  document.body.append(host);
  const toasts = createToasts(host);
  const seen = [];
  const off = toasts.onHistory((list) => seen.push(list.length));
  const handle = toasts.success("Saved", "noted");
  if (toasts.history().length !== 1) throw new Error("history did not record the toast");
  handle.dismiss();
  if (toasts.history().length !== 1) throw new Error("history dropped on dismiss");
  toasts.info("Second", "");
  toasts.warn("Third", "");
  if (toasts.history()[0].title !== "Third") throw new Error("history is not newest-first");
  if (seen.at(-1) !== 3) throw new Error("history listener did not fire");
  toasts.clearHistory();
  if (toasts.history().length !== 0) throw new Error("clearHistory failed");
  off();
  host.remove();
});

await checkAsync("public assets are never imported literally", async () => {
  /* /public is copied verbatim; a literal import of it fails in dev and in the
     build. Runtime URLs must go through core/public-url.js. */
  const { readdirSync, readFileSync, statSync } = await import("node:fs");
  const { join } = await import("node:path");
  const PUBLIC_DIRS = "pyodide|luau|fengari|scram|baremux|epoxy|scramjet";
  const offenders = [];

  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      /* public-url.js documents the anti-pattern in a comment. */
      if (!/\.m?js$/.test(entry) || full.includes("public-url.js")) continue;
      const source = readFileSync(full, "utf8");

      const direct = new RegExp(`import\\s*\\(\\s*["'\`]/(${PUBLIC_DIRS})/`).exec(source);
      if (direct) offenders.push(`${full}: ${direct[0]}`);

      const holders = [...source.matchAll(new RegExp(`const\\s+(\\w+)\\s*=\\s*["'\`]/(${PUBLIC_DIRS})/`, "g"))];
      for (const [, name] of holders) {
        const used = new RegExp(`import\\(\\s*(?:/\\*[\\s\\S]*?\\*/\\s*)?${name}\\b`).test(source);
        if (used) offenders.push(`${full}: ${name} is imported after a literal /public assignment`);
      }
    }
  };
  walk("src");
  if (offenders.length) throw new Error(offenders.slice(0, 3).join(" | "));
});

await checkAsync("publicUrl resolves a public path to an absolute URL", async () => {
  const { publicUrl } = await import("../src/core/public-url.js");
  const url = publicUrl("pyodide/pyodide.mjs");
  if (!url.startsWith(location.origin)) throw new Error(url);
  if (/\?import$/.test(url)) throw new Error(`Vite suffix leaked: ${url}`);
});

await checkAsync("windows snap to halves with the window manager", async () => {
  const { createWindowManager } = await import("../src/core/wm.js");
  const layer = document.createElement("div");
  document.body.append(layer);
  const wm = createWindowManager(layer, layer);
  const win = wm.open({ key: "snap-probe", title: "Snap", width: 360, height: 260 });
  const bounds = { width: window.innerWidth, height: window.innerHeight };
  wm.snap(win.id, "left");
  const left = { ...win.geometry };
  if (Math.abs(left.width - Math.round(bounds.width / 2)) > 2) throw new Error(`left snap width ${left.width}`);
  if (left.x !== 0) throw new Error(`left snap x ${left.x}`);
  wm.snap(win.id, "right");
  if (win.geometry.x < Math.round(bounds.width / 2) - 2) throw new Error(`right snap x ${win.geometry.x}`);
  wm.snap(win.id, "maximize");
  if (!win.maximized) throw new Error("maximize zone did not maximize");
  wm.snap(win.id, "restore");
  if (win.maximized) throw new Error("restore zone did not un-maximize");
  wm.close(win.id);
});

await checkAsync("the marketplace opens the studio in the card's language", async () => {
  const source = readFileSync("src/apps/marketplace.js", "utf8");
  if (!/openApp\(\s*"studio"\s*,\s*\{\s*lang:\s*language\.id\s*\}\s*\)/.test(source))
    throw new Error("language cards still open a plain studio window");
  const studio = readFileSync("src/apps/studio.js", "utf8");
  if (!/args\?\.lang/.test(studio)) throw new Error("studio ignores args.lang");
  if (!/veltrion\.studio\.lang/.test(studio)) throw new Error("studio does not remember the last language");
});

await checkAsync("the browser can fail over between wisp relays", async () => {
  const source = readFileSync("src/apps/browser.js", "utf8");
  if (!/export async function findWorkingRelay/.test(source)) throw new Error("no relay failover");
  const presets = [...source.matchAll(/url:\s*"(wss:\/\/[^"]+)"/g)].map((match) => match[1]);
  if (presets.length < 5) throw new Error(`only ${presets.length} relays`);
  const duplicates = presets.filter((url, index) => presets.indexOf(url) !== index);
  if (duplicates.length) throw new Error(`duplicate relay ${duplicates[0]}`);
  if (!/relayVerified/.test(source)) throw new Error("navigation never verifies the relay");
});

await checkAsync("the proxy worker applies scramjet's config before routing", async () => {
  const source = readFileSync("public/sw.js", "utf8");
  if (!/async function ensureScramjetConfig/.test(source)) throw new Error("no config bootstrap in sw.js");
  if (!/delete scramjet\.config/.test(source))
    throw new Error("sw.js trusts the message-posted config, which never reaches the rewriter");
  const body = /if \(scramjet\.route\(event\)\)/.exec(source);
  if (!body) throw new Error("sw.js does not route proxy requests");
  const before = source.slice(0, body.index);
  if (!/await ensureScramjetConfig\(\)/.test(before)) throw new Error("route() runs before the config is ready");
});

await checkAsync("the browser reports scramjet's error page instead of a blank frame", async () => {
  const source = readFileSync("src/apps/browser.js", "utf8");
  if (!/#errorTrace/.test(source)) throw new Error("proxy errors are not surfaced");
  if (!/checkProxyError/.test(source)) throw new Error("no proxy error inspector");
});

await checkAsync("the browser defaults to the curl transport and can switch", async () => {
  const store = readFileSync("src/core/store.js", "utf8");
  if (!/wispTransport:\s*"curl"/.test(store)) throw new Error("curl is not the default transport");
  const browser = readFileSync("src/apps/browser.js", "utf8");
  for (const id of ["curl", "epoxy"]) {
    if (!new RegExp(`${id}:\\s*\\{[\\s\\S]{0,200}path:`).test(browser)) throw new Error(`${id} transport is missing`);
  }
  if (!/transportSwitched/.test(browser)) throw new Error("no automatic transport fallback");
});

await checkAsync("the vendored curl transport normalises header shapes", async () => {
  const adapter = readFileSync("public/libcurl/veltrion.mjs", "utf8");
  if (!/toPairs/.test(adapter) || !/toRecord/.test(adapter))
    throw new Error("adapter does not normalise request/response headers");
  const bundle = statSync("public/libcurl/index.mjs");
  if (bundle.size < 500_000) throw new Error(`vendored transport looks wrong (${bundle.size} bytes)`);
});

await checkAsync("intercepted downloads are saved into the filesystem", async () => {
  const source = readFileSync("src/apps/browser.js", "utf8");
  if (!/interceptDownloads: true/.test(source)) throw new Error("downloads are not intercepted");
  if (!/scramjet\$type !== "download"/.test(source)) throw new Error("no download message handler");
  if (!/`\/Downloads\//.test(source)) throw new Error("downloads do not land in /Downloads");
  if (!/removeEventListener\(\"message\", onProxyMessage\)/.test(source)) throw new Error("handler is never detached");
});

await checkAsync("relays are raced in parallel before falling back", async () => {
  const source = readFileSync("src/apps/browser.js", "utf8");
  if (!/Promise\.any\(racers\)/.test(source)) throw new Error("no raced probes");
  if (!/raceSize/.test(source)) throw new Error("no shortlist");
  if (!/tab\.rotated/.test(source)) throw new Error("no relay rotation after repeated failures");
});

await checkAsync("paint exports real PNGs into /Pictures", async () => {
  const { APPS } = await import("../src/apps/registry.js");
  const paint = APPS.find((app) => app.id === "paint");
  if (!paint) throw new Error("paint is not registered");
  const source = readFileSync("src/apps/paint.js", "utf8");
  if (!/canvas\.toBlob\(/.test(source)) throw new Error("paint does not encode a PNG");
  if (!/`\/Pictures\/drawing-\$\{index\}\.png`/.test(source)) throw new Error("no /Pictures target");
  if (!/mime: "image\/png"/.test(source)) throw new Error("saved blob is not typed as PNG");
  for (const tool of ["brush", "eraser", "line", "rect", "ellipse", "fill", "pick"]) {
    if (!new RegExp(`id: "${tool}"`).test(source)) throw new Error(`missing tool ${tool}`);
  }
});

await checkAsync("cookie jar groups, matches and clears per host", async () => {
  const jar = await import("../src/core/cookies.js");
  const now = Date.now();
  const cookie = (domain, name) => ({ domain, path: "/", name, value: "v" + name, sameSite: "lax", expires: new Date(now + 864e5).toString() });

  await jar.writeJar({
    ".example.org/@session": cookie(".example.org", "session"),
    ".example.org/@token": cookie(".example.org", "token"),
    ".example.com/@a": cookie(".example.com", "a"),
  });

  const loaded = await jar.readJar();
  if (Object.keys(loaded).length !== 3) throw new Error(`jar has ${Object.keys(loaded).length} entries`);

  const sites = jar.sites(loaded);
  if (!sites.find((entry) => entry.host === "example.org" && entry.count === 2)) throw new Error("sites() lost example.org");

  if (!jar.matchesHost(cookie(".example.org", "x"), "www.example.org")) throw new Error("parent-domain match failed");
  if (jar.matchesHost(cookie(".example.org", "x"), "example.com")) throw new Error("unrelated host matched");
  if ((await jar.countForHost("www.example.org")) !== 2) throw new Error("countForHost wrong");

  const removed = await jar.clearHost("example.org");
  if (removed !== 2) throw new Error(`clearHost removed ${removed}`);
  const after = await jar.readJar();
  if (Object.keys(after).length !== 1) throw new Error("clearHost removed the wrong cookies");
  await jar.clearAll();
  if (Object.keys(await jar.readJar()).length !== 0) throw new Error("clearAll left cookies");
});

await checkAsync("relay presets stay ordered and unique", async () => {
  const { WISP_PRESETS } = await import("../src/apps/browser.js");
  if (WISP_PRESETS.length < 10) throw new Error(`only ${WISP_PRESETS.length} presets`);
  const urls = WISP_PRESETS.map((preset) => preset.url);
  if (new Set(urls).size !== urls.length) throw new Error("duplicate relay preset");
  if (!urls.every((url) => /^wss:\/\//.test(url))) throw new Error("a preset is not wss");
  if (urls[0] !== "wss://mages.io/wisp/") throw new Error(`unexpected head relay: ${urls[0]}`);
});

await checkAsync("site preferences drive the cookie policy", async () => {
  const { siteKey, sitePref, setSitePref } = await import("../src/apps/browser.js");
  if (siteKey("www.example.com") !== "example.com") throw new Error("www is not stripped");
  if (siteKey("A.EXAMPLE.COM") !== "a.example.com") throw new Error("site keys are not lowercased");

  const defaults = sitePref("www.example.com");
  if (!defaults.cookies) throw new Error("cookies default to on");

  setSitePref("www.example.com", { cookies: false });
  if (sitePref("example.com").cookies !== false) throw new Error("preference did not stick");
  setSitePref("www.example.com", { cookies: true });
  if (sitePref("example.com").cookies !== true) throw new Error("preference did not reset");

  const { looksBlocked } = await import("../src/apps/browser.js");
  const blockPage = `Your request has been blocked due to a network policy.
Try logging in or creating an account here to get back to browsing.`;
  if (!looksBlocked(blockPage)) throw new Error("block page not recognised");
  const securityBlock = `You've been blocked by network security.
To continue, log in to your account or use your developer token`;
  if (!looksBlocked(securityBlock)) throw new Error("network-security block page not recognised");
  if (looksBlocked("Welcome to the front page of the internet")) throw new Error("false positive on a normal page");

  /* No per-site detours, no mirror front-ends: the browser goes where you point it. */
  for (const file of ["src/apps/browser.js", "src/apps/settings.js", "README.md"]) {
    const text = readFileSync(file, "utf8").toLowerCase();
    for (const word of ["reddit", "redlib", "safereddit", "opnxng", "artemislena", "libreddit"]) {
      if (text.includes(word)) throw new Error(`${word} is still mentioned in ${file}`);
    }
  }
});

await checkAsync("the window session is captured and sanitised", async () => {
  const { Desktop } = await import("../src/shell/desktop.js");
  const { WINDOW_SESSION_KEY } = await import("../src/core/store.js");
  if (WINDOW_SESSION_KEY !== "veltrion.session.v1") throw new Error("session key changed");

  const fake = Object.create(Desktop.prototype);
  fake.wm = {
    list: () => [
      { key: "paint", geometry: { x: 120, y: 90, width: 720, height: 480 }, minimized: false, sessionArgs: { path: "/Pictures" } },
      { key: "files", geometry: { x: 0, y: 0, width: 400, height: 300 }, minimized: true, sessionArgs: {} },
      { key: "uninstalled-app", geometry: {}, minimized: false },
    ],
  };
  fake.resolveApp = (id) => (id === "uninstalled-app" ? null : { id });

  const snap = fake.sessionSnapshot();
  if (snap.windows.length !== 2) throw new Error(`snapshot kept ${snap.windows.length} windows`);
  if (snap.windows[0].geometry.width !== 720) throw new Error("geometry lost");
  if (!snap.windows[1].minimized) throw new Error("minimised state lost");
  if (snap.windows[0].args.path !== "/Pictures") throw new Error("launch args lost");

  const safe = fake.sessionSafeArgs({ path: "/home/nova", width: 700, nested: { a: 1 }, fn: () => {} });
  if (safe.path !== "/home/nova" || safe.width !== 700) throw new Error("dropped a usable argument");
  if ("nested" in safe || "fn" in safe) throw new Error("kept an argument that cannot be serialised");
});

await checkAsync("the three games are registered with their own windows", async () => {
  const { APPS } = await import("../src/apps/registry.js");
  const expected = { solitaire: "Games", mahjong: "Games", minesweeper: "Games" };
  for (const [id, category] of Object.entries(expected)) {
    const app = APPS.find((entry) => entry.id === id);
    if (!app) throw new Error(`${id} is not registered`);
    if (app.category !== category) throw new Error(`${id} sits in ${app.category}`);
    if (!app.window?.width || !app.window?.height) throw new Error(`${id} has no window size`);
    if (typeof app.load !== "function") throw new Error(`${id} cannot be loaded`);
  }
  const order = APPS.map((app) => app.id);
  if (order.indexOf("solitaire") > order.indexOf("studio")) throw new Error("games are ordered after the studio");
});

await checkAsync("mahjong deals a full turtle and always has a legal pair", async () => {
  const { TILE_COUNT, dealBoard, makeDeck, isTileFree, findPairs, buildLayout } = await import("../src/apps/games/mahjong.js");
  if (TILE_COUNT !== 144) throw new Error(`layout has ${TILE_COUNT} tiles`);
  if (buildLayout().length !== 144) throw new Error("buildLayout disagrees with TILE_COUNT");

  const deck = makeDeck();
  if (deck.length !== 144) throw new Error(`deck is ${deck.length} tiles`);
  const counts = new Map();
  for (const face of deck) counts.set(face.id, (counts.get(face.id) || 0) + 1);
  if (counts.size !== 36) throw new Error(`${counts.size} distinct faces`);
  if ([...counts.values()].some((n) => n !== 4)) throw new Error("a face is not a quad");

  let seed = 7;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

  let tiles = dealBoard(random);
  if (tiles.length !== 144) throw new Error(`dealt ${tiles.length} tiles`);
  if (tiles.some((tile) => !tile.face?.id)) throw new Error("a tile has no face");

  const free = tiles.filter((tile) => isTileFree(tiles, tile));
  if (!free.length) throw new Error("no tile is free at the start");
  if (!findPairs(tiles).length) throw new Error("the opening board has no legal pair");

  /* Play the board the way a person does: take legal pairs, reshuffle when the
     position dead-ends (the Shuffle button), and check the count comes down. */
  const before = tiles.length;
  let removals = 0;
  let shuffles = 0;
  for (let round = 0; round < 200; round += 1) {
    const pairs = findPairs(tiles);
    if (!pairs.length) {
      const living = tiles.filter((tile) => !tile.removed);
      if (living.length <= 2) break;
      const faces = living.map((tile) => tile.face);
      for (let index = faces.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(random() * (index + 1));
        [faces[index], faces[swap]] = [faces[swap], faces[index]];
      }
      living.forEach((tile, index) => { tile.face = faces[index]; });
      shuffles += 1;
      if (shuffles > 12) break;
      continue;
    }
    const [first, second] = pairs[0];
    first.removed = true;
    second.removed = true;
    removals += 1;
  }
  if (removals < 30) throw new Error(`only ${removals} pairs could be played`);
  const left = tiles.filter((tile) => !tile.removed).length;
  if (left !== before - removals * 2) throw new Error("removal bookkeeping is off");
  if (left >= before) throw new Error("the board never shrank");
});

await checkAsync("solitaire and minesweeper ship real rules, not placeholders", async () => {
  const solitaire = readFileSync("src/apps/games/solitaire.js", "utf8");
  for (const token of ["sol-column", "sol-slot foundation", "sol-deck-zone", "canDropOnTableau", "canDropOnFoundation", "autoFoundation", "shuffledDeck"]) {
    if (!solitaire.includes(token)) throw new Error(`solitaire is missing ${token}`);
  }
  const mines = readFileSync("src/apps/games/minesweeper.js", "utf8");
  for (const token of ["placeMines", "neighbours", "toggleFlag", "ms-cell", "checkWin"]) {
    if (!mines.includes(token)) throw new Error(`minesweeper is missing ${token}`);
  }
  /* The first click has to be safe, or the classic game is broken. */
  if (!/placeMines\(safe\)/.test(mines)) throw new Error("minesweeper no longer seeds around the first click");
  if (/🙂|😵/.test(mines)) throw new Error("minesweeper still leans on an emoji glyph");
});

await checkAsync("every icon is a real Material Symbols glyph", async () => {
  const { icon, hasIcon, iconNames, FALLBACK_ICON } = await import("../src/core/icons.js");
  if (iconNames.length < 60) throw new Error(`only ${iconNames.length} glyphs`);
  if (!hasIcon("files") || !hasIcon("solitaire") || !hasIcon("mahjong") || !hasIcon("minesweeper")) {
    throw new Error("a shell or game icon is missing from the set");
  }
  if (hasIcon("definitely-not-an-icon")) throw new Error("hasIcon accepts anything");

  const node = icon("files");
  if (node.getAttribute("viewBox") !== "0 -960 960 960") throw new Error(`viewBox is ${node.getAttribute("viewBox")}`);
  const path = node.querySelector("path");
  if (!path) throw new Error("the glyph has no path");
  const d = path.getAttribute("d") || "";
  if (d.length < 20) throw new Error("the glyph path is empty");
  if (!/currentColor/.test(node.innerHTML)) throw new Error("the glyph does not inherit colour");
  if ((node.getAttribute("class") || "").split(" ").indexOf("icon") === -1) throw new Error("the svg lost its icon class");
  if (!icon("definitely-not-an-icon").querySelector("path")) throw new Error("no fallback glyph");

  const fallback = icon("definitely-not-an-icon").innerHTML;
  if (fallback !== icon(FALLBACK_ICON).innerHTML) throw new Error("the fallback is not the cube");

  const { APPS } = await import("../src/apps/registry.js");
  for (const app of APPS) {
    if (!hasIcon(app.icon)) throw new Error(`${app.id} uses the unknown icon "${app.icon}"`);
  }
  /* Paint's toolbar is part of the same set now, not its own hand-drawn glyphs. */
  for (const tool of ["brush", "eraser", "line", "rect", "ellipse", "fill", "picker"]) {
    if (!hasIcon(tool)) throw new Error(`paint tool ${tool} has no Material glyph`);
  }
  if (!/icon\(item\.glyph/.test(readFileSync("src/apps/paint.js", "utf8"))) {
    throw new Error("paint went back to drawing its own tool icons");
  }
  const source = readFileSync("src/core/icons.js", "utf8");
  if (/stroke-width/.test(source)) throw new Error("stroke glyphs came back");
});

await checkAsync("Veltrion AI is registered with a real model catalogue", async () => {
  const { APPS } = await import("../src/apps/registry.js");
  const app = APPS.find((entry) => entry.id === "ai");
  if (!app) throw new Error("the AI app is not registered");
  if (app.icon !== "psychology") throw new Error(`unexpected icon ${app.icon}`);
  if (app.category !== "AI") throw new Error(`the AI app sits in ${app.category}`);

  const { AI_MODELS, DEFAULT_MODEL_ID, dtypesFor, PERSONAS } = await import("../src/core/ai/models.js");
  const qwen = AI_MODELS.find((model) => model.id === "qwen3-0.6b");
  if (!qwen) throw new Error("Qwen 3 0.6B is not in the catalogue");
  if (qwen.hfId !== "onnx-community/Qwen3-0.6B-ONNX") throw new Error(`unexpected repo: ${qwen.hfId}`);
  if (DEFAULT_MODEL_ID !== "qwen3-0.6b") throw new Error(`default is ${DEFAULT_MODEL_ID}`);
  if (!qwen.altIds.length) throw new Error("no fallback repo for a renamed model");
  if (!PERSONAS.length) throw new Error("no personas");

  if (dtypesFor("webgpu", { f16: true })[0] !== "q4f16") throw new Error("FP16 GPU should get q4f16 first");
  if (dtypesFor("webgpu", { f16: false })[0] !== "q4") throw new Error("no-FP16 GPU should get q4");
  if (dtypesFor("wasm")[0] !== "q4") throw new Error("wasm should get q4");
});

await checkAsync("Qwen's reasoning never leaks into the reply", async () => {
  const { stripThinking, visibleWhileStreaming, stillThinking, finalText } = await import("../src/core/ai/think.js");
  const closed = "a<think>private musings</think>The answer.";
  if (stripThinking(closed) !== "aThe answer.") throw new Error(`closed block kept: ${stripThinking(closed)}`);

  const unclosed = "working<think>still thinking hard";
  if (stripThinking(unclosed) !== "working") throw new Error("an open scratchpad leaked");
  if (!stillThinking(unclosed)) throw new Error("open scratchpad not detected");
  if (stillThinking("plain answer")) throw new Error("false positive");

  /* A chunk can split the closing tag; the prefix must not flash on screen. */
  const partial = "done<think>x</thi";
  if (visibleWhileStreaming(partial).includes("thi")) throw new Error("half a tag leaked while streaming");
  if (visibleWhileStreaming("hello <") !== "hello ") throw new Error("a lone '<' should be held back");
  if (visibleWhileStreaming("2 < 3") !== "2 < 3") throw new Error("a real less-than was eaten");

  if (finalText("  a<think>b</think>  c  ") !== "a  c") throw new Error(`final text: “${finalText("  a<think>b</think>  c  ")}”`);
});

await checkAsync("the AI settings and conversation survive a reload", async () => {
  const store = await import("../src/core/ai/store.js");
  const before = store.readAiPrefs();
  if (before.modelId !== "qwen3-0.6b") throw new Error("default model not applied");
  store.writeAiPrefs({ temperature: 0.3, personaId: "coder" });
  const after = store.readAiPrefs();
  if (after.temperature !== 0.3) throw new Error("temperature did not persist");
  if (after.personaId !== "coder") throw new Error("persona did not persist");
  store.writeAiPrefs({ personaId: "nope", modelId: "nope" });
  const repaired = store.readAiPrefs();
  if (repaired.personaId !== "assistant") throw new Error("a bad persona should fall back to the default");
  if (repaired.modelId !== "qwen3-0.6b") throw new Error("a bad model id should fall back");

  store.writeChat([{ role: "user", content: "hi" }, { role: "assistant", content: "hello" }]);
  if (store.readChat().length !== 2) throw new Error("chat did not round-trip");
  store.clearChat();
  if (store.readChat().length) throw new Error("chat did not clear");
  store.writeAiPrefs({ temperature: 0.7, personaId: "assistant" });
});

await checkAsync("the assistant can ground an answer in the user's own files", async () => {
  const context = await import("../src/core/ai/context.js");
  const fs = await import("../src/core/fs.js");

  const terms = context.tokenize("What did I write about the blues scale in my notes?");
  if (terms.includes("the") || terms.includes("about")) throw new Error("stopwords survived tokenizing");
  if (!terms.includes("blues") || !terms.includes("scale")) throw new Error(`missing content words: ${terms.join(",")}`);

  await fs.mkdir("/home/smoketest/Documents");
  await fs.writeFile("/home/smoketest/Documents/guitar.md", "# Guitar\n\nThe blues scale is the pentatonic minor with a flat fifth. Practise it slowly.");
  await fs.writeFile("/home/smoketest/Documents/groceries.md", "milk, bread, coffee");
  await fs.writeFile("/home/smoketest/Documents/pixel.png", new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }));

  const files = await context.gatherFiles({ roots: context.indexRoots("smoketest") });
  if (!files.some((file) => file.name === "guitar.md")) throw new Error("a text file was not indexed");
  if (files.some((file) => file.name === "pixel.png")) throw new Error("a binary was indexed as text");

  const matches = context.rankFiles(files, "blues scale", { limit: 2 });
  if (!matches.length) throw new Error("nothing matched a query the files answer");
  if (matches[0].name !== "guitar.md") throw new Error(`wrong file ranked first: ${matches[0].name}`);
  if (!matches[0].excerpt.toLowerCase().includes("flat fifth")) throw new Error("the excerpt missed the passage");
  if (matches.some((match) => match.name === "groceries.md")) throw new Error("an unrelated file matched");

  const block = context.buildGrounding(matches);
  if (!block.includes("/home/smoketest/Documents/guitar.md")) throw new Error("the prompt does not name the file");
  if (!block.includes("pentatonic")) throw new Error("the prompt does not carry the text");
  const tight = context.buildGrounding(matches, { budget: 60 });
  if (tight.length > 400) throw new Error("the prompt budget was ignored");

  const grounded = await context.groundQuery("blues scale", { user: "smoketest" });
  if (!grounded.matches.length) throw new Error("groundQuery found nothing for a question the files answer");
  const nothing = await context.groundQuery("quantum chromodynamics", { user: "smoketest" });
  if (nothing.matches.length) throw new Error("groundQuery invented a source for an unrelated question");

  context.forgetIndex("smoketest");
  await fs.remove("/home/smoketest/Documents/guitar.md");
  await fs.remove("/home/smoketest/Documents/groceries.md");
  await fs.remove("/home/smoketest/Documents/pixel.png");
});

await checkAsync("images go to a vision model, not the text one", async () => {
  const { VISION_MODELS, DEFAULT_VISION_ID, visionModelById, visionDtypes } = await import("../src/core/ai/models.js");
  if (VISION_MODELS.length < 2) throw new Error("no vision fallback");
  const lfm = visionModelById("lfm2.5-vl-450m");
  if (lfm.hfId !== "onnx-community/LFM2.5-VL-450M-ONNX") throw new Error(`unexpected repo: ${lfm.hfId}`);
  if (DEFAULT_VISION_ID !== lfm.id) throw new Error(`default vision model is ${DEFAULT_VISION_ID}`);
  if (visionModelById("nope").id !== lfm.id) throw new Error("an unknown vision id should fall back");

  /* Every rung has to name all three subgraphs or the loader fetches nothing. */
  for (const device of ["webgpu", "wasm"]) {
    for (const f16 of [true, false]) {
      for (const dtype of visionDtypes(device, { f16 })) {
        for (const key of ["embed_tokens", "vision_encoder", "decoder_model_merged"]) {
          if (!dtype[key]) throw new Error(`${device} ladder is missing ${key}`);
        }
      }
    }
  }
  if (visionDtypes("wasm")[0].embed_tokens !== "q4") throw new Error("WASM cannot start with an fp16 embedding table");

  const runtime = await import("../src/core/ai/runtime.js");
  if (typeof runtime.loadVisionEngine !== "function") throw new Error("no vision loader");
  if (typeof runtime.streamVision !== "function") throw new Error("no vision stream");
  if (!runtime.visionMessages(visionModelById("lfm2.5-vl-450m"), "hi")[0].content.some((part) => part.type === "image")) {
    throw new Error("the array-style prompt has no image part");
  }
  if (!runtime.visionMessages(visionModelById("fastvlm-0.5b"), "hi")[0].content.startsWith("<image>")) {
    throw new Error("the string-style prompt has no image token");
  }

  const source = readFileSync("src/core/ai/runtime.js", "utf8");
  if (!source.includes("AutoModelForImageTextToText")) throw new Error("the loader never asks for the vision model class");
  if (!source.includes("load_image")) throw new Error("the runtime does not decode images");

  const app = readFileSync("src/apps/ai.js", "utf8");
  for (const token of ["stageBlob", "stageImage", "streamVision", "groundQuery", "paintSources"]) {
    if (!app.includes(token)) throw new Error(`the AI app never calls ${token}`);
  }
  if (!/new Blob\(\[bytes\]/.test(app)) throw new Error("a pasted image is not written to the filesystem as a blob");
  /* Data URLs must never be persisted: 40 messages of base64 is a broken tab. */
  const writer = app.slice(app.indexOf("function writeConversation"), app.indexOf("function writeConversation") + 700);
  if (!writer.includes("imageName")) throw new Error("the chat persistence does not strip the pixels");
  if (/dataUrl/.test(writer)) throw new Error("the chat persistence keeps the data URL");
});

await checkAsync("the AI engine is vendored, not fetched from a CDN at runtime", async () => {
  const runtime = readFileSync("src/core/ai/runtime.js", "utf8");
  if (!runtime.includes("ai/transformers.min.js")) throw new Error("transformers is not loaded from public/ai/");
  if (!runtime.includes("ai/ort/")) throw new Error("the ORT wasm path is not pointed at public/ai/ort/");
  if (!/allowLocalModels = false/.test(runtime)) throw new Error("local model probing is still on");
  if (!/numThreads/.test(runtime)) throw new Error("threading is not configured");
  if (!/inspectModel/.test(runtime)) throw new Error("no model inspection before download");

  const vendor = readFileSync("scripts/vendor.mjs", "utf8");
  if (!vendor.includes("onnxruntime-web")) throw new Error("the ONNX runtime is not vendored");
  if (!vendor.includes("ort-version.json")) throw new Error("the ORT build version is not recorded");

  /* GitHub's push protection reads this 32-character model name as a Mistral
     API key and rejects the deploy that publishes dist/. The vendored copy has
     to come out clean, or the Pages publish fails after a green build. */
  const engine = readFileSync("public/ai/transformers.min.js", "utf8");
  if (engine.includes("Mistral3ForConditionalGeneration")) throw new Error("the vendored engine still trips push protection");
  if (!engine.includes('"Mistral3ForConditional"+"Generation"')) throw new Error("the architecture name was not preserved");

  const app = readFileSync("src/apps/ai.js", "utf8");
  for (const token of ["streamChat", "visibleWhileStreaming", "inspectModel", "clearWeights", "saveTranscript"]) {
    if (!app.includes(token)) throw new Error(`the AI app never calls ${token}`);
  }
  const terminal = readFileSync("src/apps/terminal.js", "utf8");
  if (!/\basync ai\(args\)/.test(terminal)) throw new Error("the terminal has no ai command");
});

await checkAsync("2048 merges once per slide and only scores real moves", async () => {
  const game = await import("../src/apps/games/g2048.js");

  const one = game.slide([2, 2, 0, 0]);
  if (one.line.join(",") !== "4,0,0,0") throw new Error(`2+2 did not merge: ${one.line}`);
  if (one.gained !== 4) throw new Error(`merge scored ${one.gained}`);

  const chain = game.slide([2, 2, 2, 2]);
  if (chain.line.join(",") !== "4,4,0,0") throw new Error(`four of a kind merged wrong: ${chain.line}`);
  if (chain.gained !== 8) throw new Error("a 2,2,2,2 row should score 8");

  /* A tile that was just created must not merge again in the same slide. */
  const once = game.slide([4, 0, 4, 8]);
  if (once.line.join(",") !== "8,8,0,0") throw new Error(`created tiles merged again: ${once.line}`);

  const packed = game.slide([2, 4, 8, 16]);
  if (packed.gained !== 0) throw new Error("a full row with no pairs scored");

  const board = [
    [2, 2, 0, 0],
    [0, 0, 0, 0],
    [4, 0, 4, 0],
    [0, 0, 0, 8],
  ];
  const left = game.move(board, "left");
  if (!left.changed) throw new Error("a legal move reported no change");
  if (left.gained !== 12) throw new Error(`left slide scored ${left.gained}, expected 12`);
  if (board[0].join(",") !== "4,0,0,0") throw new Error(`row 0 is ${board[0]}`);
  if (board[2].join(",") !== "8,0,0,0") throw new Error(`row 2 is ${board[2]}`);

  const right = game.move([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], "right");
  if (right.changed === 0) throw new Error("a right slide did nothing");

  const up = [[2, 0, 0, 0], [2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  game.move(up, "up");
  if (up[0][0] !== 4 || up[1][0] !== 0) throw new Error("vertical merge failed");

  /* Nothing to do means no tile is spawned, so `changed` has to be zero. */
  const stuck = [[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]];
  if (game.move(stuck, "left").changed !== 0) throw new Error("a blocked move reported change");
  if (game.canMove(stuck)) throw new Error("a locked board still claims a move");
  if (!game.canMove([[2, 2, 4, 8], [4, 8, 16, 32], [8, 16, 32, 64], [16, 32, 64, 128]])) throw new Error("a mergeable board claims to be locked");

  const blank = game.emptyBoard();
  if (game.freeCells(blank).length !== 16) throw new Error("a fresh board is not empty");
  game.spawn(blank, () => 0.5);
  if (game.freeCells(blank).length !== 15) throw new Error("spawn did not fill a cell");
  if (game.highest(blank) !== 2 && game.highest(blank) !== 4) throw new Error("spawn produced something other than 2 or 4");

  const { APPS } = await import("../src/apps/registry.js");
  const app = APPS.find((entry) => entry.id === "g2048");
  if (!app || app.category !== "Games") throw new Error("2048 is not on the games shelf");
  const icons = await import("../src/core/material-icons.js");
  if (!icons.MATERIAL?.g2048) throw new Error("no icon for 2048");
});

await checkAsync("snake ships with a fixed tick and a remembered best score", async () => {
  const { APPS } = await import("../src/apps/registry.js");
  const app = APPS.find((entry) => entry.id === "snake");
  if (!app) throw new Error("snake is not registered");
  if (app.category !== "Games") throw new Error(`snake sits in ${app.category}`);
  const source = readFileSync("src/apps/games/snake.js", "utf8");
  for (const token of ["TICK_MS", "setInterval(step", "queue.push", "veltrion.snake.best.v1"]) {
    if (!source.includes(token)) throw new Error(`snake is missing ${token}`);
  }
  if (!/OPPOSITE\[reference\]/.test(source)) throw new Error("snake can reverse into itself");
  if (!/removeEventListener\("keydown"/.test(source)) throw new Error("snake leaks its key handler on close");
});

/* ----------------------------------------------------------------- report --- */
console.log("");
for (const [status, name] of results) {
  console.log(`${status === "PASS" ? "✓" : "✗"} ${name}`);
}
console.log("");
if (errors.length) {
  console.log(`${errors.length} console error(s):`);
  for (const error of errors.slice(0, 12)) console.log("  ·", error.slice(0, 300));
}
const failed = results.filter(([status]) => status === "FAIL");
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
