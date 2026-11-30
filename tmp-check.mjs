import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath:"/tmp/chromium", pipe:true, headless:true,
  args:["--no-sandbox","--disable-setuid-sandbox","--disable-dev-shm-usage","--no-zygote","--single-process","--disable-gpu"],
  defaultViewport:{width:1440,height:900}});
const p = await b.newPage();
await p.goto("http://127.0.0.1:5173/?fast", { waitUntil: "networkidle2" });
const out = await p.evaluate(async () => {
  const pre = document.createElement("pre");
  pre.className = "ascii-logo";
  pre.textContent = "#   # ##### #\n#   # #     #";
  document.body.append(pre);
  const cs = getComputedStyle(pre);
  const rect = pre.getBoundingClientRect();
  return { font: cs.fontFamily, size: cs.fontSize, spacing: cs.letterSpacing, w: rect.width, h: rect.height, mono: cs.fontFamily };
});
console.log(JSON.stringify(out, null, 1));
const fonts = await p.evaluate(() => {
  const canvas = document.createElement("canvas").getContext("2d");
  const check = (f) => { canvas.font = `16px ${f}`; return canvas.measureText("MMMMMMMMMM").width; };
  return { mono: check("monospace"), sans: check("sans-serif"), ui: check("ui-monospace"), stack: check("ui-monospace, SFMono-Regular, Menlo, monospace") };
});
console.log("font widths", JSON.stringify(fonts));
await b.close();
