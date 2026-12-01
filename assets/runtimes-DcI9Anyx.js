import{r as e}from"./shell-C63CW2FP.js";import"./html-CYYpVYSN.js";import{t}from"./markdown-brY9CXLi.js";var n=null;function r(t){return n||(n=(async()=>await(await import(e(`pyodide/pyodide.mjs`))).loadPyodide({indexURL:e(`pyodide/`)}))(),n.catch(()=>{n=null}),n)}async function i(e,{onOutput:t=()=>{},onStatus:n}={}){let i;try{i=await r(n?e=>n(e):void 0)}catch(e){return t(`Could not load Pyodide: ${e.message}\n`,`err`),{ok:!1,error:e}}i.setStdout({batched:e=>t(e+`
`)}),i.setStderr({batched:e=>t(e+`
`,`err`)});try{return await i.runPythonAsync(e),{ok:!0}}catch(e){return t(`${e.message}\n`,`err`),{ok:!1,error:e}}}var a=null;function o(){return a||(a=new Promise((t,n)=>{if(globalThis.fengari?.lua){t(globalThis.fengari);return}if(typeof document>`u`){n(Error(`fengari is only available in a browser`));return}let r=document.createElement(`script`);r.src=e(`fengari/fengari-web.js`),r.async=!0,r.onload=()=>{globalThis.fengari?.lua?t(globalThis.fengari):n(Error(`fengari-web loaded but exposed no API`))},r.onerror=()=>n(Error(`could not load /fengari/fengari-web.js`)),document.head.append(r)}),a)}async function s(e,{onOutput:t=()=>{}}={}){let n;try{n=await o()}catch(e){return t(`Lua runtime unavailable: ${e.message}\n`,`err`),{ok:!1,error:e}}let{lua:r,lauxlib:i,lualib:a,to_luastring:s}=n,c=i.luaL_newstate();a.luaL_openlibs(c);let l=(e,t)=>{r.luaL_tolstring(e,t);let n=r.lua_tojsstring(e,-1);return r.lua_pop(e,1),n};if(r.lua_pushjsfunction(c,e=>{let n=r.lua_gettop(e),i=[];for(let t=1;t<=n;t++){let n=r.lua_type(e,t);n===r.LUA_TSTRING?i.push(r.lua_tojsstring(e,t)):n===r.LUA_TNUMBER?i.push(String(r.lua_tonumber(e,t))):n===r.LUA_TNIL?i.push(`nil`):n===r.LUA_TBOOLEAN?i.push(String(r.lua_toboolean(e,t))):i.push(l(e,t))}return t(i.join(`	`)+`
`),0}),r.lua_setglobal(c,s(`print`)),i.luaL_loadstring(c,s(e))!==r.LUA_OK){let e=r.lua_tojsstring(c,-1);return t(e+`
`,`err`),r.lua_close(c),{ok:!1,error:e}}let u=r.lua_pcall(c,0,0,0)!==r.LUA_OK,d=u?r.lua_tojsstring(c,-1):``;return u&&t(d+`
`,`err`),r.lua_close(c),u?{ok:!1,error:d}:{ok:!0}}var c=null;async function l(){return c||=await import(e(`luau/index.js`)),c}async function u(e,{onOutput:t=()=>{}}={}){let n;try{n=await l()}catch(e){return t(`Luau runtime unavailable: ${e.message}\n`,`err`),{ok:!1,error:e}}let r=null;try{r=await n.LuauState.createAsync({print:(...e)=>t(e.map(d).join(`	`)+`
`),warn:(...e)=>t(e.map(d).join(`	`)+`
`,`err`),task:{wait:()=>{}}});let i=r.loadstring(e,`=veltrion`);return typeof i==`string`?(t(i+`
`,`err`),{ok:!1,error:i}):(await i(),{ok:!0})}catch(e){return t(`${e?.message||e}\n`,`err`),{ok:!1,error:e}}finally{try{r?.destroy()}catch{}}}function d(e){if(e==null)return`nil`;if(typeof e==`object`)try{return typeof e.keys==`function`?`{ ${e.keys().map(t=>`${d(t)} = ${d(e.get(t))}`).join(`, `)} }`:JSON.stringify(e)}catch{return String(e)}return String(e)}var f=`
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
`,p=`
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
`;function m({code:e,mode:t=`js`,files:n={},username:r=`user`}){let i=`/home/${r}`;return`${t===`node`?`${f}\nlet __user = ${JSON.stringify(r)}; let __home = ${JSON.stringify(i)}; let __permittedCwd = __home; self.__files = ${JSON.stringify(n)}; self.__cwd = __home;\n${p}\n`:f}\n
;(async () => {
  const __src = ${JSON.stringify(e)};
  try {
    let result;
    if (/\\bawait\\b/.test(__src)) {
      result = await new Function("__out", '"use strict"; return (async () => {' + __src + '\\n})();')(__out);
    } else {
      result = (0, eval)(__src);
    }
    if (result !== undefined) __out("out", [result]);
    self.postMessage({ type: "done", ok: true${t===`node`?`, files: __dirty`:``} });
  } catch (error) {
    __out("err", [error && (error.stack || error.message) || String(error)]);
    self.postMessage({ type: "done", ok: false${t===`node`?`, files: __dirty`:``} });
  }
})();
`}function h({code:e,mode:t=`js`,onOutput:n=()=>{},files:r={},username:i=`user`,timeout:a=2e4}){return new Promise(o=>{let s=m({code:e,mode:t,files:r,username:i}),c=new Blob([s],{type:`text/javascript`}),l=URL.createObjectURL(c),u,d=!1,f={},p=e=>{if(!d){d=!0,clearTimeout(h);try{u?.terminate()}catch{}URL.revokeObjectURL(l),o(e)}},h=setTimeout(()=>{n(`\n[veltrion] execution timed out after ${Math.round(a/1e3)}s\n`,`err`),p({ok:!1,files:f})},a);try{u=new Worker(l)}catch(e){n(`Could not start the worker: ${e.message}\n`,`err`),p({ok:!1,files:f});return}u.onmessage=e=>{let t=e.data||{};t.type===`out`?n(t.text,t.kind===`err`?`err`:`out`):t.type===`exit`?(t.code&&n(`\n[process exited with code ${t.code}]\n`,`err`),p({ok:t.code===0,files:f})):t.type===`done`&&(f=t.files||{},p({ok:t.ok,files:f}))},u.onerror=e=>{n(`${e.message||`Worker error`}\n`,`err`),p({ok:!1,files:f})}})}function g(e){let t=e;return t=t.replace(/^\s*(import|export)\s+type\s+[^;]+;?$/gm,``),t=t.replace(/^\s*(interface|type)\s+\w+[^{=]*[={][\s\S]*?\n\}\s*;?\s*$/gm,``),t=t.replace(/\bas\s+const\b/g,``),t=t.replace(/\bas\s+[A-Za-z_$][\w$<>[\]., |&]*/g,``),t=t.replace(/(\)|\w)\s*:\s*[A-Za-z_$][\w$<>[\]., |&]*/g,`$1`),t=t.replace(/<[A-Za-z_$][\w$<>[\]., |&]*>\s*(?=\()/g,``),t=t.replace(/\)\s*:\s*[A-Za-z_$][\w$<>[\]., |&]*\s*\{/g,`) {`),t=t.replace(/\b(private|public|protected|readonly|declare|abstract)\s+/g,``),t=t.replace(/\bnever\b|\bunknown\b|\bany\b/g,`any`),t}var _=[{id:`html`,name:`HTML`,ext:`html`,color:`#ef4444`,kind:`web`,description:`Static page, rendered in a sandboxed frame`,starter:`<!doctype html>
<html>
  <head>
    <style>
      body { margin: 0; height: 100vh; display: grid; place-items: center;
             font-family: system-ui; background: #0a0a16; color: #fff; }
      h1 { font-size: 40px; background: linear-gradient(90deg,#a855f7,#22d3ee);
           -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    </style>
  </head>
  <body>
    <h1>Hello from Veltrion</h1>
  </body>
</html>`},{id:`bundle`,name:`HTML + CSS + JS`,ext:`html`,color:`#f97316`,kind:`web-bundle`,description:`Three files, bundled and served from the virtual filesystem`,starter:{"index.html":`<!doctype html>
<html>
  <head>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <h1>Bundle app</h1>
    <button id="go">Count: 0</button>
    <script src="app.js"><\/script>
  </body>
</html>`,"style.css":`body {
  margin: 0; height: 100vh; display: grid; place-items: center; gap: 18px;
  font-family: system-ui; background: #07070f; color: #eef0ff;
}
h1 { font-weight: 700; letter-spacing: -0.02em; }
button {
  padding: 12px 22px; border-radius: 999px; border: 0; cursor: pointer;
  font-weight: 600; background: linear-gradient(135deg,#a855f7,#22d3ee); color: #06040f;
}`,"app.js":`let count = 0;
const button = document.getElementById("go");
button.addEventListener("click", () => {
  count++;
  button.textContent = "Count: " + count;
});`}},{id:`js`,name:`JavaScript`,ext:`js`,color:`#facc15`,kind:`worker`,description:`Runs in an isolated web worker`,starter:`const fib = (n) => (n < 2 ? n : fib(n - 1) + fib(n - 2));

for (let i = 1; i <= 12; i++) console.log("fib(" + i + ") =", fib(i));

console.log("done");`},{id:`node`,name:`Node.js`,ext:`js`,color:`#4ade80`,kind:`node`,description:`Node-style modules with a virtual fs shim`,starter:`const fs = require("fs");
const path = require("path");
const os = require("os");

const file = "/home/" + (os.userInfo().username || "user") + "/node-demo.txt";
fs.writeFileSync(file, "written by Node.js inside a browser tab\\n");
console.log("wrote", file);
console.log(fs.readFileSync(file, "utf8").trim());

console.log("platform:", process.platform, "· node", process.version);
console.log("cwd:", process.cwd());`},{id:`python`,name:`Python`,ext:`py`,color:`#38bdf8`,kind:`python`,description:`CPython via Pyodide — real stdlib`,starter:`import math, random, statistics

values = [random.gauss(0, 1) for _ in range(50)]
print("n =", len(values))
print("mean =", round(statistics.mean(values), 4))
print("stdev =", round(statistics.stdev(values), 4))

for wave in range(1, 5):
    print("·" * int(20 * abs(math.sin(wave / 2))))`},{id:`lua`,name:`Lua 5.3`,ext:`lua`,color:`#6366f1`,kind:`lua`,description:`Full Lua VM compiled to WebAssembly`,starter:`local people = { "nova", "orion", "vega" }

for i, name in ipairs(people) do
  print(string.format("%d. %s (%d letters)", i, name, #name))
end

local total = 0
for i = 1, 10 do total = total + i ^ 2 end
print("sum of squares 1..10 =", total)`},{id:`luau`,name:`Luau`,ext:`luau`,color:`#22d3ee`,kind:`luau`,description:`Roblox's Luau dialect, compiled to wasm`,starter:`local function sum(...: number): number
	local total = 0
	for _, value in { ... } do
		total += value
	end
	return total
end

print("sum:", sum(1, 2, 3, 4, 5))

local words = { "veltrion", "luau", "neon" }
table.sort(words, function(a, b) return #a < #b end)
print(table.concat(words, " "))`},{id:`typescript`,name:`TypeScript`,ext:`ts`,color:`#3b82f6`,kind:`worker`,transforms:[`typescript`],description:`Types stripped, then executed as JavaScript`,starter:`type Point = { x: number; y: number };

const points: Point[] = [
  { x: 1, y: 2 },
  { x: -4, y: 7 },
  { x: 9, y: 0 },
];

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

for (let i = 1; i < points.length; i++) {
  console.log("segment", i, distance(points[i - 1], points[i]).toFixed(3));
}`},{id:`markdown`,name:`Markdown`,ext:`md`,color:`#a3a3a3`,kind:`markdown`,description:`Rendered document`,starter:`# Notes

Veltrion renders **markdown** straight from the virtual filesystem.

- [x] Ships with a small renderer
- [ ] No external dependencies
- \`inline code\` works too

> Everything is stored locally in IndexedDB.
`}];function v(e){return _.find(t=>t.id===e)||_[0]}function y(e){return v({html:`html`,htm:`html`,js:`js`,mjs:`js`,ts:`typescript`,py:`python`,lua:`lua`,luau:`luau`,md:`markdown`}[e]||`js`)}async function b({lang:e,code:n=``,files:r={},username:a=`user`,onOutput:o=()=>{},onPreview:c}){let l=v(e);switch(l.kind){case`web`:case`web-bundle`:return c?.(n),{ok:!0};case`markdown`:return c?.(t(n)),{ok:!0};case`python`:return i(n,{onOutput:o});case`lua`:return s(n,{onOutput:o});case`luau`:return u(n,{onOutput:o});case`node`:return await h({code:n,mode:`node`,files:r,username:a,onOutput:o});default:return h({code:l.transforms?.includes(`typescript`)?g(n):n,mode:`js`,onOutput:o})}}export{y as n,b as runSource,_ as t};