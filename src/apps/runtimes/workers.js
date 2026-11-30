/**
 * JavaScript and Node-style runtimes. Both execute inside a throwaway web
 * worker so an infinite loop cannot freeze the desktop — we terminate it.
 *
 * The Node runtime gets a small but honest shim over the Veltrion virtual
 * filesystem: a snapshot of files is handed to the worker, and anything the
 * script writes comes back to be persisted.
 */

const PRELUDE = `
const __fmt = (value) => {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.stack || value.message;
  if (typeof value === "function") return "[Function " + (value.name || "anonymous") + "]";
  try {
    if (typeof value === "object" && value !== null) {
      const seen = new WeakSet();
      return JSON.stringify(value, (key, nested) => {
        if (typeof nested === "object" && nested !== null) {
          if (seen.has(nested)) return "[Circular]";
          seen.add(nested);
        }
        if (typeof nested === "bigint") return nested.toString() + "n";
        return nested;
      }, 2);
    }
    return String(value);
  } catch {
    return String(value);
  }
};

const __out = (kind, args) => {
  self.postMessage({ type: "out", kind, text: args.map(__fmt).join(" ") + "\\n" });
};

const __console = {};
for (const level of ["log", "info", "debug", "warn", "error", "trace", "dir"]) {
  __console[level] = (...args) => __out(level === "error" || level === "warn" ? "err" : "out", args);
}
__console.table = (...args) => __out("out", args);
__console.group = () => {};
__console.groupEnd = () => {};
__console.time = () => {};
__console.timeEnd = () => {};
globalThis.console = __console;

self.addEventListener("unhandledrejection", (event) => {
  __out("err", [String(event.reason && (event.reason.stack || event.reason.message) || event.reason)]);
  self.postMessage({ type: "done", ok: false });
});

self.addEventListener("error", (event) => {
  __out("err", [event.message || "Script error"]);
});
`;

const NODE_SHIM = `
const __snapshot = self.__files || {};
const __dirty = {};
let __cwd = self.__cwd || "/";
const __norm = (p) => {
  let raw = String(p).replace(/\\\\/g, "/");
  const base = __cwd || "/";
  if (!raw.startsWith("/")) raw = (base === "/" ? "" : base) + "/" + raw;
  const parts = raw.split("/").filter(Boolean);
  const stack = [];
  for (const part of parts) {
    if (part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return "/" + stack.join("/");
};
const __dirs = () => {
  const set = new Set(["/"]);
  for (const key of Object.keys(__snapshot)) {
    const parts = key.split("/").filter(Boolean);
    for (let i = 1; i < parts.length; i++) set.add("/" + parts.slice(0, i).join("/"));
  }
  return set;
};

const fs = {
  readFileSync(path, encoding) {
    const key = __norm(path);
    if (!(key in __snapshot)) {
      const error = new Error("ENOENT: no such file or directory, open '" + path + "'");
      error.code = "ENOENT";
      throw error;
    }
    const value = __snapshot[key];
    return encoding ? value : value;
  },
  writeFileSync(path, data) {
    const key = __norm(path);
    __snapshot[key] = String(data);
    __dirty[key] = __snapshot[key];
  },
  appendFileSync(path, data) {
    const key = __norm(path);
    __snapshot[key] = (__snapshot[key] || "") + String(data);
    __dirty[key] = __snapshot[key];
  },
  existsSync(path) {
    const key = __norm(path);
    return key in __snapshot || __dirs().has(key);
  },
  readdirSync(path) {
    const key = __norm(path);
    const names = new Set();
    for (const file of Object.keys(__snapshot)) {
      if (file.startsWith(key === "/" ? "/" : key + "/")) {
        const rest = file.slice(key === "/" ? 1 : key.length + 1);
        if (rest) names.add(rest.split("/")[0]);
      }
    }
    return [...names];
  },
  mkdirSync() {},
  rmSync(path) {
    delete __snapshot[__norm(path)];
    __dirty[__norm(path)] = null;
  },
  unlinkSync(path) {
    delete __snapshot[__norm(path)];
    __dirty[__norm(path)] = null;
  },
  statSync(path) {
    const key = __norm(path);
    const isDirectory = !(key in __snapshot) && __dirs().has(key);
    return {
      isDirectory: () => isDirectory,
      isFile: () => !isDirectory,
      size: isDirectory ? 0 : (__snapshot[key] || "").length,
      mtime: new Date(),
    };
  },
  readFile(path, encoding, callback) {
    const cb = typeof encoding === "function" ? encoding : callback;
    try { cb(null, fs.readFileSync(path, typeof encoding === "string" ? encoding : null)); }
    catch (error) { cb(error); }
  },
  writeFile(path, data, callback) {
    try { fs.writeFileSync(path, data); callback?.(null); }
    catch (error) { callback?.(error); }
  },
};

const path = {
  join: (...parts) => __norm(parts.join("/")),
  resolve: (...parts) => __norm(parts.join("/")),
  dirname: (p) => { const n = __norm(p); const i = n.lastIndexOf("/"); return i <= 0 ? "/" : n.slice(0, i); },
  basename: (p, ext) => {
    const n = __norm(p);
    const base = n.slice(n.lastIndexOf("/") + 1);
    return ext && base.endsWith(ext) ? base.slice(0, -ext.length) : base;
  },
  extname: (p) => { const base = __norm(p); const i = base.lastIndexOf("."); return i > 0 ? base.slice(i) : ""; },
  sep: "/",
};

const os = {
  platform: () => "veltrion",
  arch: () => "wasm32",
  homedir: () => __home,
  tmpdir: () => "/tmp",
  EOL: "\\n",
  cpus: () => [{ model: "Veltrion wasm core", speed: 1000 }],
  totalmem: () => 512 * 1024 * 1024,
  freemem: () => 256 * 1024 * 1024,
  userInfo: () => ({ username: __user, homedir: __home, shell: "/bin/veltrion" }),
};

const util = {
  format: (...args) => args.map(__fmt).join(" "),
  inspect: (value) => __fmt(value),
  types: { isDate: (v) => v instanceof Date, isRegExp: (v) => v instanceof RegExp },
};

class Buffer extends Uint8Array {
  static from(input) {
    if (typeof input === "string") return new Buffer(new TextEncoder().encode(input));
    return new Buffer(input);
  }
  toString(encoding) {
    if (encoding === "hex") return [...this].map((b) => b.toString(16).padStart(2, "0")).join("");
    return new TextDecoder().decode(this);
  }
}

const crypto = {
  randomUUID: () => "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (c ^ (Math.random() * 16 >> (c / 4))).toString(16)),
  randomBytes: (n) => Buffer.from(Array.from({ length: n }, () => Math.floor(Math.random() * 256))),
};

const process = {
  version: "v20.0.0-veltrion",
  platform: "veltrion",
  arch: "wasm32",
  argv: ["node", "app.js"],
  env: { HOME: __home, USER: __user, PATH: "/bin" },
  cwd: () => __cwd,
  chdir: (dir) => {
    const next = __norm(dir);
    if (!__dirs().has(next) && !(next in __snapshot)) throw new Error("ENOENT: no such directory, chdir '" + dir + "'");
    __cwd = next;
    return undefined;
  },
  exit: (code = 0) => { self.postMessage({ type: "exit", code }); },
  stdout: { write: (text) => __out("out", [String(text).replace(/\\n$/, "")]) },
  stderr: { write: (text) => __out("err", [String(text).replace(/\\n$/, "")]) },
  nextTick: (fn, ...args) => setTimeout(() => fn(...args), 0),
  hrtime: () => [Math.floor(performance.now() / 1000), 0],
};

const MODULES = {
  fs, "fs/promises": fs, path, "path/posix": path, os, util, crypto, process,
  assert: { ok: (value, message) => { if (!value) throw new Error(message || "Assertion failed"); } },
  events: class EventEmitter {
    constructor() { this.listeners = {}; }
    on(name, fn) { (this.listeners[name] ||= []).push(fn); return this; }
    addListener(name, fn) { return this.on(name, fn); }
    emit(name, ...args) { (this.listeners[name] || []).forEach((fn) => fn(...args)); return true; }
  },
  buffer: { Buffer },
  url: { URL: self.URL, URLSearchParams: self.URLSearchParams },
};

const require = (name) => {
  const key = String(name).replace(/^node:/, "");
  if (key in MODULES) return MODULES[key];
  throw new Error("Cannot find module '" + name + "' (Veltrion's Node shim provides fs, path, os, util, crypto, events, buffer, url)");
};
const module = { exports: {} };
const exports = module.exports;
globalThis.require = require;
globalThis.process = process;
globalThis.Buffer = Buffer;
globalThis.module = module;
globalThis.exports = exports;
`;

/**
 * @param {object} options
 * @param {string} options.code
 * @param {"js"|"node"} options.mode
 * @param {(text:string, kind?:"out"|"err")=>void} options.onOutput
 * @param {Record<string,string>} [options.files] VFS snapshot for the Node shim
 * @param {string} [options.username]
 * @param {number} [options.timeout]
 */
export function buildWorkerSource({ code, mode = "js", files = {}, username = "user" }) {
  const home = `/home/${username}`;
  const header =
    mode === "node"
      ? `${PRELUDE}\nlet __user = ${JSON.stringify(username)}; let __home = ${JSON.stringify(home)}; let __permittedCwd = __home; self.__files = ${JSON.stringify(files)}; self.__cwd = __home;\n${NODE_SHIM}\n`
      : PRELUDE;

  const epilogue = `
;(async () => {
  const __src = ${JSON.stringify(code)};
  try {
    let result;
    if (/\\bawait\\b/.test(__src)) {
      result = await new Function("__out", '"use strict"; return (async () => {' + __src + '\\n})();')(__out);
    } else {
      result = (0, eval)(__src);
    }
    if (result !== undefined) __out("out", [result]);
    self.postMessage({ type: "done", ok: true${mode === "node" ? ", files: __dirty" : ""} });
  } catch (error) {
    __out("err", [error && (error.stack || error.message) || String(error)]);
    self.postMessage({ type: "done", ok: false${mode === "node" ? ", files: __dirty" : ""} });
  }
})();
`;

  return `${header}\n${epilogue}`;
}

export function runWorkerScript({ code, mode = "js", onOutput = () => {}, files = {}, username = "user", timeout = 20000 }) {
  return new Promise((resolve) => {
    const source = buildWorkerSource({ code, mode, files, username });
    const blob = new Blob([source], { type: "text/javascript" });
    const url = URL.createObjectURL(blob);
    let worker;
    let settled = false;
    let wrote = {};

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        worker?.terminate();
      } catch {
        /* ignore */
      }
      URL.revokeObjectURL(url);
      resolve(result);
    };

    const timer = setTimeout(() => {
      onOutput(`\n[veltrion] execution timed out after ${Math.round(timeout / 1000)}s\n`, "err");
      finish({ ok: false, files: wrote });
    }, timeout);

    try {
      worker = new Worker(url);
    } catch (error) {
      onOutput(`Could not start the worker: ${error.message}\n`, "err");
      finish({ ok: false, files: wrote });
      return;
    }

    worker.onmessage = (event) => {
      const data = event.data || {};
      if (data.type === "out") onOutput(data.text, data.kind === "err" ? "err" : "out");
      else if (data.type === "exit") {
        if (data.code) onOutput(`\n[process exited with code ${data.code}]\n`, "err");
        finish({ ok: data.code === 0, files: wrote });
      } else if (data.type === "done") {
        wrote = data.files || {};
        finish({ ok: data.ok, files: wrote });
      }
    };

    worker.onerror = (event) => {
      onOutput(`${event.message || "Worker error"}\n`, "err");
      finish({ ok: false, files: wrote });
    };
  });
}

/** Very small TypeScript → JavaScript transform: strips type syntax, keeps code. */
export function stripTypes(source) {
  let output = source;
  output = output.replace(/^\s*(import|export)\s+type\s+[^;]+;?$/gm, "");
  output = output.replace(/^\s*(interface|type)\s+\w+[^{=]*[={][\s\S]*?\n\}\s*;?\s*$/gm, "");
  output = output.replace(/\bas\s+const\b/g, "");
  output = output.replace(/\bas\s+[A-Za-z_$][\w$<>[\]., |&]*/g, ""); // value as Type
  output = output.replace(/(\)|\w)\s*:\s*[A-Za-z_$][\w$<>[\]., |&]*/g, "$1"); // x: Type
  output = output.replace(/<[A-Za-z_$][\w$<>[\]., |&]*>\s*(?=\()/g, ""); // generics on calls
  output = output.replace(/\)\s*:\s*[A-Za-z_$][\w$<>[\]., |&]*\s*\{/g, ") {");
  output = output.replace(/\b(private|public|protected|readonly|declare|abstract)\s+/g, "");
  output = output.replace(/\bnever\b|\bunknown\b|\bany\b/g, "any");
  return output;
}
