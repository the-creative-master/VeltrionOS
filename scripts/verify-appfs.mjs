/**
 * End-to-end check that an installed app's files work *together*:
 * relative + root-absolute CSS/JS/JSON/image references, nested folders and a
 * small binary asset. Development only (needs a local Chromium).
 */
import puppeteer from "puppeteer-core";

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || "/tmp/chromium",
  pipe: true,
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--single-process", "--disable-gpu"],
  defaultViewport: { width: 1280, height: 860 },
});

const page = await browser.newPage();
const logs = [];
page.on("console", (m) => logs.push(`${m.type()}: ${m.text()}`));
page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
page.on("requestfailed", (r) => logs.push(`requestfailed: ${r.url()}`));
page.on("response", (r) => {
  if (r.status() >= 400) logs.push(`http ${r.status()}: ${r.url()}`);
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await page.goto("http://127.0.0.1:5173/?fast", { waitUntil: "networkidle2" });
await page.waitForSelector(".setup-card", { timeout: 20000 });

/* setup wizard */
const next = () => page.evaluate(() => document.querySelector(".setup-actions .btn.primary").click());
await next();
await wait(250);
await page.evaluate(() => {
  const inputs = [...document.querySelectorAll(".setup-fields input")];
  inputs[0].value = "nova";
  inputs[0].dispatchEvent(new Event("input", { bubbles: true }));
  inputs[1].value = "Nova";
  inputs[1].dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector(".setup-actions .btn.primary").click();
});
await wait(250);
await page.evaluate(() => {
  for (const input of document.querySelectorAll(".setup-fields input[type=password]")) {
    input.value = "hunter2veltrion";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  document.querySelector(".setup-actions .btn.primary").click();
});
await wait(300);
await next();
await wait(300);
await page.evaluate(() => {
  const box = document.querySelector(".checkline input");
  box.checked = true;
  box.dispatchEvent(new Event("change", { bubbles: true }));
  document.querySelector(".setup-actions .btn.primary").click();
});
await wait(300);
await next();
await page.waitForSelector(".desktop", { timeout: 20000 });
await wait(1200);

/* install a deliberately multi-file app */
const installed = await page.evaluate(async () => {
  const { installApp } = await import("/src/apps/marketplace/install.js");
  const { detectEntry } = await import("/src/apps/marketplace/github.js");

  const png = await new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 4;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(0, 0, 4, 4);
    canvas.toBlob(resolve, "image/png");
  });

  const files = {
    "index.html": `<!doctype html>
<html>
  <head>
    <link rel="stylesheet" href="/style.css" />
    <link rel="icon" href="/img/dot.png" />
  </head>
  <body>
    <h1 id="title">waiting</h1>
    <p id="asset">-</p>
    <p id="json">-</p>
    <img id="pic" src="/img/dot.png" alt="dot" />
    <p id="bg">bg</p>
    <p id="mod">-</p>
    <script src="/src/main.js"></script>
    <script type="module" src="./src/mod.js"></script>
  </body>
</html>`,
    "style.css": `body { background: #123456; } #title { color: rgb(0, 255, 0); } #bg { background-image: url(/img/dot.png); width: 8px; height: 8px; }`,
    "src/mod.js": `import { twice } from "./util.js";
import { label } from "../lib/helper.js";
document.getElementById("mod").textContent = label(twice(21));`,
    "src/util.js": "export const twice = (n) => n * 2;",
    "lib/helper.js": 'export const label = (n) => "mod:" + n;',
    "src/main.js": `
      document.getElementById("title").textContent = "assets work";
      document.getElementById("asset").textContent = getComputedStyle(document.getElementById("title")).color;
      fetch("/data/info.json")
        .then((r) => r.json())
        .then((data) => { document.getElementById("json").textContent = data.answer; })
        .catch((error) => { document.getElementById("json").textContent = "fetch failed: " + error.message; });
      document.getElementById("pic").addEventListener("load", () => {
        document.getElementById("asset").textContent += " | img " + document.getElementById("pic").naturalWidth;
      });
    `,
    "data/info.json": JSON.stringify({ answer: "json-ok" }),
    "img/dot.png": png,
    "dist/index.html": `<!doctype html><link rel="stylesheet" href="./assets/app.css"><div id="deep">deep</div><script src="./assets/app.js"></script>`,
    "dist/assets/app.css": "#deep { color: rgb(1, 2, 3); }",
    "dist/assets/app.js": `document.getElementById("deep").textContent = "nested ok";`,
  };

  const detected = detectEntry(files);
  const record = await installApp({
    desktop: window.veltrion,
    name: "Fixture App",
    language: "html",
    files,
    entry: "index.html",
    baseDir: "",
  });
  const deep = await installApp({
    desktop: window.veltrion,
    name: "Nested Fixture",
    language: "html",
    files,
    entry: "dist/index.html",
  });
  return { detected, record, deep };
});

const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", `${name}${detail ? ` — ${detail}` : ""}`]);

check("detectEntry picks index.html at the root", installed.detected.entry === "index.html", installed.detected.entry);
check("detectEntry reports no missing assets", installed.detected.warnings.length === 0, JSON.stringify(installed.detected.warnings));

/* open the app and read what the iframe actually rendered */
await page.evaluate((id) => window.veltrion.openApp(id), installed.record.id);
await wait(2500);

const rendered = await page.evaluate(() => {
  const frame = document.querySelector(".window iframe");
  const doc = frame?.contentDocument;
  if (!doc) return { error: "no iframe document" };
  const pick = (id) => doc.getElementById(id)?.textContent?.trim();
  const img = doc.getElementById("pic");
  return {
    title: pick("title"),
    asset: pick("asset"),
    json: pick("json"),
    imgWidth: img?.naturalWidth || 0,
    mod: pick("mod"),
    cssUrl: doc.styleSheets?.[0]?.cssRules
      ? [...doc.styleSheets[0].cssRules].map((rule) => rule.style?.backgroundImage || "").join(" ")
      : "",
    bg: doc.defaultView?.getComputedStyle(doc.body).backgroundColor,
    href: doc.location.href,
  };
});

check("entry document loaded", !rendered.error, rendered.error || rendered.href);
check("root-absolute CSS applied", rendered.bg === "rgb(18, 52, 86)", rendered.bg);
check("root-absolute script ran", rendered.title === "assets work", rendered.title);
check("module-free script sees CSS", (rendered.asset || "").includes("rgb(0, 255, 0)"), rendered.asset);
check("root-absolute image decoded", rendered.imgWidth === 4, String(rendered.imgWidth));
check("json fetch resolved", rendered.json === "json-ok", rendered.json);
check("ES modules import siblings and parents", rendered.mod === "mod:42", rendered.mod);
check("stylesheet url() rewritten", (rendered.cssUrl || "").includes("/appfs/"), rendered.cssUrl);

/* nested entry: dist/index.html + dist/assets/* */
await page.evaluate((id) => window.veltrion.openApp(id), installed.deep.id);
await wait(2200);
const nested = await page.evaluate(() => {
  const frames = [...document.querySelectorAll(".window iframe")];
  const doc = frames[frames.length - 1]?.contentDocument;
  return doc?.getElementById("deep")?.textContent?.trim() || "(nothing)";
});
check("nested entry resolves its relative assets", nested === "nested ok", nested);

const problems = logs.filter((line) => /http 4|http 5|requestfailed|pageerror/.test(line) && !line.includes("favicon"));
check("no missing files or errors", problems.length === 0, problems.slice(0, 4).join(" | "));

console.log("");
for (const [status, name] of results) console.log(`${status === "PASS" ? "✓" : "✗"} ${name}`);
if (problems.length) {
  console.log("\nnetwork/console problems:");
  for (const line of problems.slice(0, 10)) console.log("  ·", line);
}
await browser.close();
process.exit(results.some(([status]) => status === "FAIL") ? 1 : 0);
