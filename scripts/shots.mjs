/**
 * Screenshot harness (development only).
 *
 * Needs a Chromium you can drive: `npm i -D puppeteer-core` plus either a local
 * Chrome via CHROME_BIN or @sparticuz/chromium. The app itself has no such
 * dependency — this file is only used to eyeball layouts at different widths:
 *
 *   VIEWPORT=390x844 node scripts/shots-mobile.mjs
 */
import { mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";

const OUT = process.env.SHOTS || "/tmp/shots";
mkdirSync(OUT, { recursive: true });
const only = process.argv[2] || "all";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || "/tmp/chromium",
  pipe: true,
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--no-zygote",
    "--single-process",
    ...(process.env.NOGL ? ["--disable-gpu"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]),
    "--font-render-hinting=none",
  ],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
const logs = [];
page.on("console", (message) => {
  const text = message.text();
  if (text.includes("[vite]")) return;
  logs.push(`${message.type()}: ${text.slice(0, 240)}`);
});
page.on("pageerror", (error) => logs.push(`pageerror: ${error.message}`));
page.on("error", (error) => logs.push(`target: ${error.message}`));

const shot = async (name) => {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("shot", name);
};

await page.goto(`http://127.0.0.1:5173/${only === "fast" ? "?fast" : ""}`, { waitUntil: "domcontentloaded" });

if (only === "all" || only === "boot") {
  await page.waitForSelector(".boot", { timeout: 15000 });
  await sleep(1600);
  await shot("01-boot-early");
  await sleep(2400);
  await shot("02-boot-mid");
  await sleep(1400);
  await shot("03-boot-wordmark");
}

if (only === "boot") {
  await browser.close();
  process.exit(0);
}

await page.waitForSelector(".setup-card", { timeout: 25000 });
await sleep(600);
await shot("04-setup-welcome");

const click = (selector) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`missing ${sel}`);
    el.click();
  }, selector);

if (only === "all") {
  await click(".setup-actions .btn.primary");
  await sleep(500);
  await shot("05-setup-identity");

  await page.evaluate(() => {
    const inputs = [...document.querySelectorAll(".setup-fields input")];
    const set = (el, value) => {
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    set(inputs[0], "nova");
    set(inputs[1], "Nova Vega");
    document.querySelector(".setup-actions .btn.primary").click();
  });
  await sleep(500);
  await page.evaluate(() => {
    for (const input of document.querySelectorAll(".setup-fields input[type=password]")) {
      input.value = "hunter2veltrion";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    document.querySelector(".setup-actions .btn.primary").click();
  });
  await sleep(700);
  await shot("06-setup-appearance");

  await click(".setup-actions .btn.primary");
  await sleep(600);
  await shot("07-setup-recovery");

  await page.evaluate(() => {
    const input = document.querySelector(".checkline input");
    input.checked = true;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector(".setup-actions .btn.primary").click();
  });
  await sleep(600);
  await shot("08-setup-ready");

  await click(".setup-actions .btn.primary");
}

await page.waitForSelector(".desktop", { timeout: 30000 });
await sleep(1800);
await shot("09-desktop");

await page.evaluate(() => document.querySelector(".shelf-launcher")?.click());
await sleep(900);
await shot("10-launcher");
await page.keyboard.press("Escape");
await sleep(300);

const openApp = async (id) => {
  await page.evaluate((appId) => window.veltrion?.openApp(appId), id);
  await sleep(1100);
};

for (const [id, name] of [
  ["files", "11-files"],
  ["studio", "12-studio"],
  ["marketplace", "13-marketplace"],
  ["terminal", "14-terminal"],
  ["settings", "15-settings"],
  ["browser", "16-browser"],
  ["calculator", "17-calculator"],
  ["taskmanager", "18-taskmanager"],
  ["about", "19-about"],
]) {
  await openApp(id);
  await shot(name);
  await page.evaluate(() => window.veltrion?.wm?.close());
  await sleep(300);
}

await page.evaluate(() => window.veltrion?.showQuickPanel());
await sleep(700);
await shot("20-quickpanel");
await page.keyboard.press("Escape");
await sleep(300);

await page.evaluate(() => window.veltrion?.lock());
await sleep(1200);
await shot("21-lock");

console.log("\n--- console ---");
for (const line of logs) console.log(line);

await browser.close();
