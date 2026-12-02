/**
 * Veltrion OS — virtual filesystem.
 *
 * Flat records in IndexedDB, addressed by absolute path:
 *   { path, name, parent, type: 'dir'|'file', mime, size, content, blob, ... }
 *
 * Text is stored as `content`, binaries as `blob`. The service worker serves
 * these records straight out of the same store for /appfs/<appId>/<path>.
 */
import { idbAll, idbDelete, idbGet, idbPut, emit } from "./store.js";
import { formatBytes } from "./dom.js";

export const ROOT = "/";

export function normalize(path) {
  const parts = String(path || "/")
    .replace(/\\/g, "/")
    .split("/")
    .filter(Boolean);
  const stack = [];
  for (const part of parts) {
    if (part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return "/" + stack.join("/");
}

export function joinPath(...parts) {
  return normalize(parts.filter(Boolean).join("/"));
}

export function parentOf(path) {
  const norm = normalize(path);
  if (norm === "/") return null;
  const index = norm.lastIndexOf("/");
  return index <= 0 ? "/" : norm.slice(0, index);
}

export function baseName(path) {
  const norm = normalize(path);
  if (norm === "/") return "/";
  return norm.slice(norm.lastIndexOf("/") + 1);
}

export function extensionOf(path) {
  const name = baseName(path);
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
}

export function mimeFor(name) {
  const ext = String(name).toLowerCase().split(".").pop();
  return (
    {
      html: "text/html",
      htm: "text/html",
      css: "text/css",
      js: "text/javascript",
      mjs: "text/javascript",
      json: "application/json",
      md: "text/markdown",
      txt: "text/plain",
      py: "text/x-python",
      lua: "text/x-lua",
      luau: "text/x-luau",
      ts: "text/typescript",
      svg: "image/svg+xml",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      webp: "image/webp",
      ico: "image/x-icon",
      woff: "font/woff",
      woff2: "font/woff2",
      ttf: "font/ttf",
      otf: "font/otf",
      eot: "application/vnd.ms-fontobject",
      mp3: "audio/mpeg",
      wav: "audio/wav",
      ogg: "audio/ogg",
      oga: "audio/ogg",
      mp4: "video/mp4",
      webm: "video/webm",
      avif: "image/avif",
      bmp: "image/bmp",
      map: "application/json",
      webmanifest: "application/manifest+json",
      jsonld: "application/ld+json",
      xml: "application/xml",
      csv: "text/csv",
      yml: "text/yaml",
      yaml: "text/yaml",
      toml: "text/plain",
      sh: "text/plain",
      glsl: "text/plain",
      frag: "text/plain",
      vert: "text/plain",
      wasm: "application/wasm",
      pdf: "application/pdf",
      zip: "application/zip",
      glb: "model/gltf-binary",
      gltf: "model/gltf+json",
      obj: "text/plain",
      fbx: "application/octet-stream",
    }[ext] || "application/octet-stream"
  );
}

const TEXTUAL = /^(text\/|application\/(json|javascript|xml|wasm)|image\/svg)/;

export function isTextual(record) {
  if (!record) return false;
  if (typeof record.content === "string") return true;
  if (record.blob) return TEXTUAL.test(record.mime || "");
  return false;
}

/* ------------------------------------------------------------------ read --- */
export async function stat(path) {
  const norm = normalize(path);
  if (norm === "/") return { path: "/", name: "/", type: "dir", size: 0, system: true };
  return idbGet("fs", norm);
}

export async function exists(path) {
  return Boolean(await stat(path));
}

export async function list(path, { dirsFirst = true } = {}) {
  const norm = normalize(path);
  const all = await idbAll("fs");
  const children = all.filter((record) => record.parent === norm);
  if (dirsFirst) {
    children.sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    });
  }
  return children;
}

export async function readText(path) {
  const record = await stat(path);
  if (!record) throw new Error(`File not found: ${path}`);
  if (typeof record.content === "string") return record.content;
  if (record.blob) return record.blob.text();
  return "";
}

export async function readBlob(path) {
  const record = await stat(path);
  if (!record) throw new Error(`File not found: ${path}`);
  if (record.blob) return record.blob;
  return new Blob([record.content ?? ""], { type: record.mime || "text/plain" });
}

export async function readDataUrl(path) {
  const record = await stat(path);
  if (record?.dataUrl) return record.dataUrl;
  const blob = await readBlob(path);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

/* ----------------------------------------------------------------- write --- */
async function ensureParents(path) {
  const parent = parentOf(path);
  if (!parent || parent === "/") return;
  const existing = await stat(parent);
  if (existing) return;
  await ensureParents(parent);
  await idbPut("fs", {
    path: parent,
    name: baseName(parent),
    parent: parentOf(parent) || "/",
    type: "dir",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    size: 0,
  });
}

export async function mkdir(path) {
  const norm = normalize(path);
  if (norm === "/") return;
  const existing = await stat(norm);
  if (existing) {
    if (existing.type !== "dir") throw new Error(`${baseName(norm)} already exists as a file`);
    return existing;
  }
  await ensureParents(norm);
  const record = {
    path: norm,
    name: baseName(norm),
    parent: parentOf(norm) || "/",
    type: "dir",
    size: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await idbPut("fs", record);
  emit("fs", { type: "change", path: norm });
  return record;
}

export async function writeFile(path, data, options = {}) {
  const norm = normalize(path);
  if (norm === "/") throw new Error("Cannot write to the filesystem root");
  await ensureParents(norm);
  const existing = await stat(norm);
  if (existing?.type === "dir") throw new Error(`${baseName(norm)} is a folder`);

  const isBlob = typeof Blob !== "undefined" && data instanceof Blob;
  const mime = options.mime || existing?.mime || mimeFor(norm);
  const record = {
    path: norm,
    name: baseName(norm),
    parent: parentOf(norm) || "/",
    type: "file",
    mime,
    size: isBlob ? data.size : new Blob([String(data)]).size,
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now(),
    appId: options.appId ?? existing?.appId,
    readonly: options.readonly ?? existing?.readonly ?? false,
  };
  if (isBlob) {
    record.blob = data;
    record.content = undefined;
  } else {
    record.content = String(data);
    record.blob = undefined;
  }
  await idbPut("fs", record);
  emit("fs", { type: "change", path: norm });
  return record;
}

export async function appendText(path, text) {
  const existing = (await stat(path)) ? await readText(path) : "";
  return writeFile(path, existing + text);
}

export async function remove(path) {
  const norm = normalize(path);
  if (norm === "/") throw new Error("The filesystem root cannot be removed");
  const all = await idbAll("fs");
  const doomed = all.filter((record) => record.path === norm || record.path.startsWith(norm + "/"));
  for (const record of doomed) await idbDelete("fs", record.path);
  emit("fs", { type: "change", path: norm });
}

export async function rename(from, to) {
  const norm = normalize(from);
  const target = normalize(to);
  const record = await stat(norm);
  if (!record) throw new Error(`Cannot rename missing path ${norm}`);
  if (record.type === "dir") {
    const all = await idbAll("fs");
    const children = all.filter((child) => child.path.startsWith(norm + "/"));
    for (const child of children) {
      const newPath = target + child.path.slice(norm.length);
      await idbDelete("fs", child.path);
      await idbPut("fs", { ...child, path: newPath, parent: parentOf(newPath) || "/", name: baseName(newPath) });
    }
  }
  await idbDelete("fs", norm);
  await ensureParents(target);
  await idbPut("fs", { ...record, path: target, name: baseName(target), parent: parentOf(target) || "/" });
  emit("fs", { type: "change", path: target });
  return target;
}

export async function copy(from, to) {
  const record = await stat(from);
  if (!record) throw new Error(`Cannot copy missing path ${from}`);
  if (record.type === "dir") {
    await mkdir(to);
    const all = await idbAll("fs");
    for (const child of all.filter((item) => item.path.startsWith(normalize(from) + "/"))) {
      const newPath = normalize(to) + child.path.slice(normalize(from).length);
      await idbPut("fs", { ...child, path: newPath, parent: parentOf(newPath) || "/", name: baseName(newPath) });
    }
  } else if (record.blob) {
    await writeFile(to, record.blob, { mime: record.mime });
  } else {
    await writeFile(to, record.content ?? "", { mime: record.mime });
  }
  emit("fs", { type: "change", path: normalize(to) });
}

/* -------------------------------------------------------------- helpers --- */
export async function usage() {
  const all = await idbAll("fs");
  const byApp = new Map();
  let total = 0;
  for (const record of all) {
    if (record.type !== "file") continue;
    total += record.size || 0;
    if (record.path.startsWith("/apps/")) {
      const appId = record.path.split("/")[2];
      byApp.set(appId, (byApp.get(appId) || 0) + (record.size || 0));
    }
  }
  return { total, count: all.length, byApp, label: formatBytes(total) };
}

/** Snapshot the whole tree — used by Settings → Backup. */
export async function exportTree() {
  const all = await idbAll("fs");
  return Promise.all(
    all.map(async (record) => {
      if (record.type === "dir") return { ...record };
      if (record.blob) {
        const buffer = new Uint8Array(await record.blob.arrayBuffer());
        let binary = "";
        for (let i = 0; i < buffer.length; i += 0x8000) {
          binary += String.fromCharCode.apply(null, buffer.subarray(i, i + 0x8000));
        }
        return { ...record, blob: undefined, base64: btoa(binary) };
      }
      return { ...record };
    }),
  );
}

export async function importTree(records, { merge = true } = {}) {
  if (!merge) {
    const all = await idbAll("fs");
    for (const record of all) await idbDelete("fs", record.path);
  }
  for (const record of records) {
    const entry = { ...record };
    if (entry.base64) {
      const binary = atob(entry.base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      entry.blob = new Blob([bytes], { type: entry.mime || "application/octet-stream" });
      delete entry.base64;
    }
    await idbPut("fs", entry);
  }
  emit("fs", { type: "reset" });
}

/* ------------------------------------------------------------- seeding --- */
const WELCOME = (name) => `# Welcome to Veltrion OS, ${name}.

You are running a full desktop **inside a browser tab**: real windows,
a real filesystem, real runtimes, and a marketplace that can turn any public
GitHub repository into an app on your dock.

## Things worth trying

1. **Marketplace → Code Studio** — write a Python one-liner and hit Run.
   Pyodide executes it locally; nothing is uploaded.
2. **Marketplace → Import repo** — try \`owner/repo\`, for example a small
   HTML game, and Veltrion will pull every file and install it as an app.
3. **Veltriax Browser** — pick a wisp relay in the toolbar and browse the real
   web through it.
4. **Terminal** — type \`neofetch\`, then \`help\`.
5. **Settings → Appearance** — six neon themes, six wallpapers, live accent.

## Where things live

- \`/home/${name}\` — your files
- \`/apps\` — imported and generated applications
- \`/system\` — system notes

Everything is stored locally in IndexedDB. Keep your recovery key safe: it is
the only way to reclaim this profile if you clear site data.
`;

const HELLO_PY = `# Runs on Pyodide — real CPython, sandboxed in this tab.
import math, platform

print("Python", platform.python_version(), "on Veltrion OS")
print()

for n in range(1, 9):
    bars = "#" * int(28 * math.sin(n / 9 * math.pi))
    print(f"{n:>2} | {bars}")

print()
print("Try: import json, random, statistics — the stdlib is available.")
`;

const HELLO_LUA = `-- Lua 5.3 via fengari
local function fib(n)
  if n < 2 then return n end
  return fib(n - 1) + fib(n - 2)
end

for i = 1, 14 do
  io.write(string.format("%d ", fib(i)))
end
print()

local t = { "neon", "glass", "aurora" }
table.sort(t)
print("themes: " .. table.concat(t, ", "))
`;

const HELLO_LUAU = `-- Luau (Roblox dialect) compiled to wasm
local function greet(name: string): string
\treturn "Hello, " .. name .. "!"
end

print(greet("Veltrion"))
print(greet("Luau"))

local total = 0
for i = 1, 100 do
\ttotal += i
end
print("sum 1..100 =", total)
`;

const STARTER_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Starter</title>
    <style>
      :root { color-scheme: dark; }
      body {
        margin: 0; min-height: 100vh; display: grid; place-items: center;
        font-family: ui-sans-serif, system-ui;
        background: radial-gradient(circle at 30% 20%, #2a1052, #06060f 60%);
        color: #fff;
      }
      .card {
        padding: 34px 42px; border-radius: 22px; text-align: center;
        background: rgba(255,255,255,.06);
        border: 1px solid rgba(255,255,255,.14);
        box-shadow: 0 30px 80px -30px #000;
        backdrop-filter: blur(20px);
      }
      h1 { margin: 0 0 6px; font-size: 30px; letter-spacing: -.02em; }
      p { margin: 0; color: #a9a6c9; font-size: 14px; }
      button {
        margin-top: 20px; padding: 10px 18px; border-radius: 999px; cursor: pointer;
        border: 0; font-weight: 600;
        background: linear-gradient(135deg, #a855f7, #22d3ee); color: #0a0614;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Hello, Veltrion.</h1>
      <p>This HTML app lives in your virtual filesystem.</p>
      <button onclick="document.querySelector('p').textContent = 'You clicked it. Ship something.'">
        Click me
      </button>
    </div>
  </body>
</html>
`;

export async function seedHome(username) {
  const home = `/home/${username}`;
  await mkdir("/home");
  await mkdir("/apps");
  await mkdir("/system");
  await mkdir(home);
  await mkdir(`${home}/Documents`);
  await mkdir(`${home}/Pictures`);
  await mkdir(`${home}/Projects`);
  await mkdir(`${home}/Downloads`);

  const seed = [
    [`${home}/welcome.md`, WELCOME(username), "text/markdown"],
    [`${home}/Documents/ideas.md`, "# Ideas\n\n- [ ] Build a game in the Code Studio\n- [ ] Import a GitHub repo\n- [ ] Try the wisp browser\n", "text/markdown"],
    [`${home}/Projects/hello.py`, HELLO_PY, "text/x-python"],
    [`${home}/Projects/hello.lua`, HELLO_LUA, "text/x-lua"],
    [`${home}/Projects/hello.luau`, HELLO_LUAU, "text/x-luau"],
    [`${home}/Projects/starter.html`, STARTER_HTML, "text/html"],
    [
      "/system/kernel.log",
      `veltrion 0.1.5.1-beta · neon kernel\nboot ok · vfs mounted · compositor online\nuser: ${username}\n`,
      "text/plain",
    ],
  ];
  for (const [path, content, mime] of seed) {
    if (!(await exists(path))) await writeFile(path, content, { mime, readonly: path.startsWith("/system") });
  }
  return home;
}
