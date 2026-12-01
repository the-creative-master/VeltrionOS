/**
 * Language catalogue for the Code Studio, the app runner and the marketplace.
 * `kind` decides how a source blob is executed.
 */
export const LANGUAGES = [
  {
    id: "html",
    name: "HTML",
    ext: "html",
    color: "#ef4444",
    kind: "web",
    description: "Static page, rendered in a sandboxed frame",
    starter: `<!doctype html>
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
</html>`,
  },
  {
    id: "bundle",
    name: "HTML + CSS + JS",
    ext: "html",
    color: "#f97316",
    kind: "web-bundle",
    description: "Three files, bundled and served from the virtual filesystem",
    starter: {
      "index.html": `<!doctype html>
<html>
  <head>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <h1>Bundle app</h1>
    <button id="go">Count: 0</button>
    <script src="app.js"></script>
  </body>
</html>`,
      "style.css": `body {
  margin: 0; height: 100vh; display: grid; place-items: center; gap: 18px;
  font-family: system-ui; background: #07070f; color: #eef0ff;
}
h1 { font-weight: 700; letter-spacing: -0.02em; }
button {
  padding: 12px 22px; border-radius: 999px; border: 0; cursor: pointer;
  font-weight: 600; background: linear-gradient(135deg,#a855f7,#22d3ee); color: #06040f;
}`,
      "app.js": `let count = 0;
const button = document.getElementById("go");
button.addEventListener("click", () => {
  count++;
  button.textContent = "Count: " + count;
});`,
    },
  },
  {
    id: "js",
    name: "JavaScript",
    ext: "js",
    color: "#facc15",
    kind: "worker",
    description: "Runs in an isolated web worker",
    starter: `const fib = (n) => (n < 2 ? n : fib(n - 1) + fib(n - 2));

for (let i = 1; i <= 12; i++) console.log("fib(" + i + ") =", fib(i));

console.log("done");`,
  },
  {
    id: "node",
    name: "Node.js",
    ext: "js",
    color: "#4ade80",
    kind: "node",
    description: "Node-style modules with a virtual fs shim",
    starter: `const fs = require("fs");
const path = require("path");
const os = require("os");

const file = "/home/" + (os.userInfo().username || "user") + "/node-demo.txt";
fs.writeFileSync(file, "written by Node.js inside a browser tab\\n");
console.log("wrote", file);
console.log(fs.readFileSync(file, "utf8").trim());

console.log("platform:", process.platform, "· node", process.version);
console.log("cwd:", process.cwd());`,
  },
  {
    id: "python",
    name: "Python",
    ext: "py",
    color: "#38bdf8",
    kind: "python",
    description: "CPython via Pyodide — real stdlib",
    starter: `import math, random, statistics

values = [random.gauss(0, 1) for _ in range(50)]
print("n =", len(values))
print("mean =", round(statistics.mean(values), 4))
print("stdev =", round(statistics.stdev(values), 4))

for wave in range(1, 5):
    print("·" * int(20 * abs(math.sin(wave / 2))))`,
  },
  {
    id: "lua",
    name: "Lua 5.3",
    ext: "lua",
    color: "#6366f1",
    kind: "lua",
    description: "Full Lua VM compiled to WebAssembly",
    starter: `local people = { "nova", "orion", "vega" }

for i, name in ipairs(people) do
  print(string.format("%d. %s (%d letters)", i, name, #name))
end

local total = 0
for i = 1, 10 do total = total + i ^ 2 end
print("sum of squares 1..10 =", total)`,
  },
  {
    id: "luau",
    name: "Luau",
    ext: "luau",
    color: "#22d3ee",
    kind: "luau",
    description: "Roblox's Luau dialect, compiled to wasm",
    starter: `local function sum(...: number): number
\tlocal total = 0
\tfor _, value in { ... } do
\t\ttotal += value
\tend
\treturn total
end

print("sum:", sum(1, 2, 3, 4, 5))

local words = { "veltrion", "luau", "neon" }
table.sort(words, function(a, b) return #a < #b end)
print(table.concat(words, " "))`,
  },
  {
    id: "typescript",
    name: "TypeScript",
    ext: "ts",
    color: "#3b82f6",
    kind: "worker",
    transforms: ["typescript"],
    description: "Types stripped, then executed as JavaScript",
    starter: `type Point = { x: number; y: number };

const points: Point[] = [
  { x: 1, y: 2 },
  { x: -4, y: 7 },
  { x: 9, y: 0 },
];

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

for (let i = 1; i < points.length; i++) {
  console.log("segment", i, distance(points[i - 1], points[i]).toFixed(3));
}`,
  },
  {
    id: "markdown",
    name: "Markdown",
    ext: "md",
    color: "#a3a3a3",
    kind: "markdown",
    description: "Rendered document",
    starter: `# Notes

Veltrion renders **markdown** straight from the virtual filesystem.

- [x] Ships with a small renderer
- [ ] No external dependencies
- \`inline code\` works too

> Everything is stored locally in IndexedDB.
`,
  },
];

export function languageById(id) {
  return LANGUAGES.find((language) => language.id === id) || LANGUAGES[0];
}

export function languageForExtension(ext) {
  const map = {
    html: "html",
    htm: "html",
    js: "js",
    mjs: "js",
    ts: "typescript",
    py: "python",
    lua: "lua",
    luau: "luau",
    md: "markdown",
  };
  return languageById(map[ext] || "js");
}
