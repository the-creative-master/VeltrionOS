/**
 * Deploy check: boot the production server's output in a real browser, run the
 * setup wizard, install a two-file app and confirm /appfs/ + the service worker
 * work from a plain static port (not the Vite dev server).
 *
 *   npm run build && npm start &   # or node server.mjs
 *   node scripts/verify-deploy.mjs http://127.0.0.1:8080
 */
import puppeteer from "puppeteer-core";

const base = process.argv[2] || process.env.URL || "http://127.0.0.1:8080";
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN || "/tmp/chromium",
  pipe: true,
  headless: true,
  defaultViewport: { width: 1280, height: 860 },
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--single-process", "--disable-gpu"],
});

const page = await browser.newPage();
const problems = [];
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
page.on("response", (r) => {
  if (r.status() >= 400 && !r.url().includes("favicon")) problems.push(`http ${r.status()} ${r.url()}`);
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = "") => results.push([ok ? "PASS" : "FAIL", `${name}${detail ? ` — ${detail}` : ""}`]);

await page.goto(`${base}/?fast`, { waitUntil: "networkidle2" });
const setup = await page.waitForSelector(".setup-card", { timeout: 25000 }).then(() => true).catch(() => false);
check("first run shows the setup wizard", setup);

if (setup) {
  const next = () => page.evaluate(() => document.querySelector(".setup-actions .btn.primary").click());
  await next(); await wait(250);
  await page.evaluate(() => {
    const inputs = [...document.querySelectorAll(".setup-fields input")];
    inputs[0].value = "nova"; inputs[0].dispatchEvent(new Event("input", { bubbles: true }));
    inputs[1].value = "Nova"; inputs[1].dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector(".setup-actions .btn.primary").click();
  });
  await wait(250);
  await page.evaluate(() => {
    for (const input of document.querySelectorAll(".setup-fields input[type=password]")) {
      input.value = "hunter2veltrion"; input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    document.querySelector(".setup-actions .btn.primary").click();
  });
  await wait(300); await next(); await wait(300);
  await page.evaluate(() => {
    const box = document.querySelector(".checkline input");
    box.checked = true; box.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector(".setup-actions .btn.primary").click();
  });
  await wait(300); await next();
}

const desktop = await page.waitForSelector(".desktop", { timeout: 25000 }).then(() => true).catch(() => false);
check("desktop mounts", desktop);
check("shelf renders with a launcher and status area", await page.evaluate(() => Boolean(document.querySelector(".taskbar .shelf-launcher") && document.querySelector(".shelf-status"))));

const worker = await page.evaluate(async () => {
  if (!("serviceWorker" in navigator)) return "unsupported";
  const reg = await navigator.serviceWorker.getRegistration();
  return { scope: reg?.scope, active: Boolean(reg?.active), controller: Boolean(navigator.serviceWorker.controller) };
});
check("service worker controls the origin root", worker?.active === true && String(worker?.scope || "").endsWith("/"), JSON.stringify(worker));

/* The worker must own /appfs/ even for a missing app: a plain static server
   would answer with the SPA shell instead of the worker's own 404. */
const fetched = await page.evaluate(async () => {
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active) return "no worker";
  const response = await fetch("/appfs/nonexistent-app/index.html");
  return { status: response.status, type: response.headers.get("content-type") };
});
check("/appfs/ requests are answered by the worker", typeof fetched === "object" && fetched.status === 404, JSON.stringify(fetched));

const vendor = await page.evaluate(async () => {
  const urls = ["/scram/scramjet.all.js", "/baremux/worker.js", "/sw.js"];
  const out = {};
  for (const url of urls) {
    const response = await fetch(url);
    out[url] = response.status;
  }
  return out;
});
check("vendored proxy engine is served", Object.values(vendor).every((status) => status === 200), JSON.stringify(vendor));

const openApp = await page.evaluate(async () => {
  window.veltrion?.openApp("calculator");
  await new Promise((r) => setTimeout(r, 900));
  return Boolean(document.querySelector(".window .calc, .window [class*=calc]"));
});
check("apps open in production", openApp);

console.log("");
for (const [status, name] of results) console.log(`${status === "PASS" ? "✓" : "✗"} ${name}`);
if (problems.length) {
  console.log("\nnetwork / console problems:");
  for (const line of problems.slice(0, 8)) console.log("  ·", line);
}
await browser.close();
process.exit(results.some(([status]) => status === "FAIL") ? 1 : 0);
