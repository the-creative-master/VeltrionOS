/**
 * Veltrion OS — themes and procedural wallpapers.
 *
 * The whole UI is tinted from two CSS variables, so a theme change is instant
 * and costs nothing. Wallpapers are painted on a canvas instead of shipping
 * bitmaps: six looks, zero bytes downloaded.
 */
import { h } from "../core/dom.js";

export const THEMES = [
  { id: "violet", name: "Neon Violet", accent: "#a855f7", accent2: "#22d3ee", swatch: ["#a855f7", "#22d3ee"] },
  { id: "cyan", name: "Deep Cyan", accent: "#22d3ee", accent2: "#6366f1", swatch: ["#22d3ee", "#6366f1"] },
  { id: "magenta", name: "Plasma", accent: "#f472b6", accent2: "#8b5cf6", swatch: ["#f472b6", "#8b5cf6"] },
  { id: "lime", name: "Toxic Lime", accent: "#a3e635", accent2: "#22d3ee", swatch: ["#a3e635", "#22d3ee"] },
  { id: "amber", name: "Solar Flare", accent: "#fbbf24", accent2: "#fb7185", swatch: ["#fbbf24", "#fb7185"] },
  { id: "ice", name: "Cryo", accent: "#93c5fd", accent2: "#a78bfa", swatch: ["#93c5fd", "#a78bfa"] },
];

export const WALLPAPERS = [
  { id: "aurora", name: "Aurora Drift" },
  { id: "nebula", name: "Nebula Field" },
  { id: "grid", name: "Synth Horizon" },
  { id: "prism", name: "Prism Fold" },
  { id: "circuit", name: "Circuit Bloom" },
  { id: "monolith", name: "Monolith" },
];

export function themeById(id) {
  return THEMES.find((theme) => theme.id === id) || THEMES[0];
}

export function applyTheme(settings) {
  const theme = themeById(settings.theme);
  const root = document.documentElement;
  root.style.setProperty("--accent", theme.accent);
  root.style.setProperty("--accent-2", theme.accent2);
  root.dataset.theme = theme.id;
  root.dataset.wallpaper = settings.wallpaper;
  root.classList.toggle("reduce-motion", Boolean(settings.reduceMotion));
  root.classList.toggle("no-transparency", !settings.transparency);
  root.dataset.clock = settings.use24h ? "24" : "12";
}

/* ------------------------------------------------------------------------ */

const TAU = Math.PI * 2;

function hexToRgb(hex) {
  const value = hex.replace("#", "");
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

const rgba = (hex, alpha) => {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
};

function paintAurora(ctx, w, hgt, t, theme) {
  ctx.fillStyle = "#05060f";
  ctx.fillRect(0, 0, w, hgt);
  ctx.globalCompositeOperation = "lighter";

  const blobs = [
    { c: theme.accent, x: 0.28, y: 0.32, r: 0.62, sx: 0.21, sy: 0.17, p: 0 },
    { c: theme.accent2, x: 0.74, y: 0.28, r: 0.58, sx: 0.19, sy: 0.23, p: 2.1 },
    { c: "#3b1d8f", x: 0.52, y: 0.78, r: 0.72, sx: 0.14, sy: 0.19, p: 4.2 },
    { c: theme.accent2, x: 0.9, y: 0.8, r: 0.42, sx: 0.25, sy: 0.13, p: 1.2 },
  ];

  for (const blob of blobs) {
    const cx = (blob.x + Math.sin(t * blob.sx + blob.p) * 0.12) * w;
    const cy = (blob.y + Math.cos(t * blob.sy + blob.p) * 0.1) * hgt;
    const radius = blob.r * Math.max(w, hgt);
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, rgba(blob.c, 0.5));
    gradient.addColorStop(0.45, rgba(blob.c, 0.16));
    gradient.addColorStop(1, rgba(blob.c, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.fill();
  }

  // a long diagonal light sweep, like the reference wallpaper
  const sweep = ctx.createLinearGradient(w * 0.1, hgt * 0.05, w * 0.85, hgt);
  sweep.addColorStop(0, rgba(theme.accent, 0.1));
  sweep.addColorStop(0.5, rgba("#ffffff", 0.045));
  sweep.addColorStop(1, rgba(theme.accent2, 0.09));
  ctx.fillStyle = sweep;
  ctx.fillRect(0, 0, w, hgt);
  ctx.globalCompositeOperation = "source-over";
}

function makeStars(count, w, hgt) {
  return Array.from({ length: count }, () => ({
    x: Math.random() * w,
    y: Math.random() * hgt,
    z: 0.3 + Math.random() * 0.7,
    tw: Math.random() * TAU,
  }));
}

let starCache = null;

function paintNebula(ctx, w, hgt, t, theme) {
  ctx.fillStyle = "#03030a";
  ctx.fillRect(0, 0, w, hgt);
  ctx.globalCompositeOperation = "lighter";

  const clouds = [
    [0.3, 0.35, theme.accent, 0.34],
    [0.68, 0.62, theme.accent2, 0.26],
    [0.5, 0.1, "#4c1d95", 0.28],
  ];
  for (const [x, y, color, alpha] of clouds) {
    const cx = (x + Math.sin(t * 0.05 + x * 9) * 0.04) * w;
    const cy = (y + Math.cos(t * 0.04 + y * 7) * 0.04) * hgt;
    const radius = Math.max(w, hgt) * 0.55;
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, rgba(color, alpha));
    gradient.addColorStop(0.6, rgba(color, alpha * 0.25));
    gradient.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, hgt);
  }

  if (!starCache || starCache.w !== w || starCache.h !== hgt) {
    starCache = { w, h: hgt, stars: makeStars(Math.round((w * hgt) / 4200), w, hgt) };
  }
  for (const star of starCache.stars) {
    const twinkle = 0.55 + Math.sin(t * 1.6 + star.tw) * 0.45;
    ctx.fillStyle = `rgba(255,255,255,${0.15 + twinkle * 0.55 * star.z})`;
    const size = star.z * 1.5;
    ctx.fillRect(star.x + Math.sin(t * 0.03) * 6 * star.z, star.y, size, size);
  }
  ctx.globalCompositeOperation = "source-over";
}

function paintGrid(ctx, w, hgt, t, theme) {
  const horizon = hgt * 0.62;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#05030f");
  sky.addColorStop(0.55, "#160b33");
  sky.addColorStop(1, rgba(theme.accent, 0.32));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon);

  // sun
  const sunY = horizon - hgt * 0.06;
  const sunR = Math.min(w, hgt) * 0.16;
  const sun = ctx.createRadialGradient(w / 2, sunY, 0, w / 2, sunY, sunR * 2.4);
  sun.addColorStop(0, rgba(theme.accent2, 0.85));
  sun.addColorStop(0.5, rgba(theme.accent, 0.35));
  sun.addColorStop(1, rgba(theme.accent, 0));
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(w / 2, sunY, sunR * 2.4, 0, TAU);
  ctx.fill();

  ctx.fillStyle = "#04030c";
  ctx.fillRect(0, horizon, w, hgt - horizon);

  ctx.strokeStyle = rgba(theme.accent, 0.45);
  ctx.lineWidth = 1;
  const rows = 16;
  for (let i = 0; i < rows; i++) {
    const progress = ((i + (t * 0.35) % 1) / rows) ** 2.1;
    const y = horizon + progress * (hgt - horizon);
    ctx.globalAlpha = Math.min(1, progress * 3.2);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.5;
  for (let i = -14; i <= 14; i++) {
    ctx.beginPath();
    ctx.moveTo(w / 2 + i * (w / 22) * 0.18, horizon);
    ctx.lineTo(w / 2 + i * (w / 8), hgt);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const glow = ctx.createLinearGradient(0, horizon - 40, 0, horizon + 40);
  glow.addColorStop(0, rgba(theme.accent2, 0));
  glow.addColorStop(0.5, rgba(theme.accent2, 0.22));
  glow.addColorStop(1, rgba(theme.accent2, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, horizon - 40, w, 80);
}

function paintPrism(ctx, w, hgt, t, theme) {
  ctx.fillStyle = "#07060f";
  ctx.fillRect(0, 0, w, hgt);
  ctx.save();
  ctx.translate(w / 2, hgt / 2);
  ctx.rotate(t * 0.08);
  const gradient = ctx.createConicGradient ? ctx.createConicGradient(t * 0.05, 0, 0) : null;
  if (gradient) {
    gradient.addColorStop(0, rgba(theme.accent, 0.55));
    gradient.addColorStop(0.25, rgba("#0b0616", 0.9));
    gradient.addColorStop(0.5, rgba(theme.accent2, 0.5));
    gradient.addColorStop(0.75, rgba("#0b0616", 0.92));
    gradient.addColorStop(1, rgba(theme.accent, 0.55));
    ctx.fillStyle = gradient;
  } else {
    ctx.fillStyle = rgba(theme.accent, 0.3);
  }
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * TAU;
    const radius = Math.max(w, hgt) * 0.62;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.globalCompositeOperation = "lighter";
  const glow = ctx.createRadialGradient(w * 0.5, hgt * 0.45, 0, w * 0.5, hgt * 0.45, Math.max(w, hgt) * 0.5);
  glow.addColorStop(0, rgba("#ffffff", 0.1));
  glow.addColorStop(0.6, rgba(theme.accent, 0.1));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, hgt);
  ctx.globalCompositeOperation = "source-over";
}

let nodeCache = null;

function paintCircuit(ctx, w, hgt, t, theme) {
  ctx.fillStyle = "#05060e";
  ctx.fillRect(0, 0, w, hgt);
  if (!nodeCache || nodeCache.w !== w || nodeCache.h !== hgt) {
    const count = Math.max(26, Math.round((w * hgt) / 46000));
    const nodes = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * hgt,
      vx: (Math.random() - 0.5) * 0.08,
      vy: (Math.random() - 0.5) * 0.08,
    }));
    nodeCache = { w, h: hgt, nodes };
  }
  const nodes = nodeCache.nodes;
  for (const node of nodes) {
    node.x += node.vx;
    node.y += node.vy;
    if (node.x < 0 || node.x > w) node.vx *= -1;
    if (node.y < 0 || node.y > hgt) node.vy *= -1;
  }
  const maxDist = Math.min(w, hgt) * 0.19;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const dx = nodes[i].x - nodes[j].x;
      const dy = nodes[i].y - nodes[j].y;
      const dist = Math.hypot(dx, dy);
      if (dist > maxDist) continue;
      const alpha = (1 - dist / maxDist) * 0.28;
      ctx.strokeStyle = rgba(theme.accent2, alpha);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(nodes[i].x, nodes[i].y);
      ctx.lineTo(nodes[j].x, nodes[j].y);
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "lighter";
  for (const [index, node] of nodes.entries()) {
    const pulse = 0.4 + Math.sin(t * 1.4 + index) * 0.35;
    ctx.fillStyle = rgba(theme.accent, pulse);
    ctx.beginPath();
    ctx.arc(node.x, node.y, 1.7, 0, TAU);
    ctx.fill();
  }
  const vignette = ctx.createRadialGradient(w / 2, hgt / 2, Math.min(w, hgt) * 0.2, w / 2, hgt / 2, Math.max(w, hgt) * 0.8);
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(0,0,0,0.7)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, hgt);
  ctx.globalCompositeOperation = "source-over";
}

function paintMonolith(ctx, w, hgt, t, theme) {
  ctx.fillStyle = "#04050b";
  ctx.fillRect(0, 0, w, hgt);
  const glow = ctx.createLinearGradient(0, 0, 0, hgt * 0.6);
  glow.addColorStop(0, rgba(theme.accent, 0.16));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, hgt * 0.6);

  ctx.save();
  ctx.translate(w / 2, hgt * 0.52);
  ctx.rotate(-0.18);
  const slab = ctx.createLinearGradient(-w * 0.1, 0, w * 0.1, 0);
  slab.addColorStop(0, "rgba(255,255,255,0.02)");
  slab.addColorStop(0.5, rgba(theme.accent2, 0.14));
  slab.addColorStop(1, "rgba(255,255,255,0.02)");
  ctx.fillStyle = slab;
  const slabW = Math.min(w * 0.24, 420);
  const slabH = Math.min(hgt * 0.62, 620);
  ctx.fillRect(-slabW / 2, -slabH / 2, slabW, slabH);
  ctx.strokeStyle = rgba(theme.accent, 0.35);
  ctx.lineWidth = 1;
  ctx.strokeRect(-slabW / 2, -slabH / 2, slabW, slabH);
  ctx.restore();

  const halo = ctx.createRadialGradient(w / 2, hgt * 0.52, 0, w / 2, hgt * 0.52, Math.max(w, hgt) * 0.42);
  halo.addColorStop(0, rgba(theme.accent2, 0.09 + Math.sin(t * 0.6) * 0.02));
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, hgt);
}

const PAINTERS = {
  aurora: paintAurora,
  nebula: paintNebula,
  grid: paintGrid,
  prism: paintPrism,
  circuit: paintCircuit,
  monolith: paintMonolith,
};

/**
 * Mount the wallpaper canvas. Returns { setTheme, setWallpaper, destroy }.
 */
export function mountWallpaper(host, settings) {
  const canvas = h("canvas", { class: "wallpaper-canvas", "aria-hidden": "true" });
  const overlay = h("div", { class: "wallpaper-overlay", "aria-hidden": "true" });
  host.append(canvas, overlay);
  const ctx = canvas.getContext("2d", { alpha: false });

  let theme = themeById(settings.theme);
  let wallpaper = PAINTERS[settings.wallpaper] ? settings.wallpaper : "aurora";
  let raf = 0;
  let width = 0;
  let height = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  let motion = settings.wallpaperMotion !== false && !settings.reduceMotion;
  let start = performance.now();

  function resize() {
    width = host.clientWidth || window.innerWidth;
    height = host.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    starCache = null;
    nodeCache = null;
    draw(0);
  }

  function draw(t) {
    const painter = PAINTERS[wallpaper] || paintAurora;
    ctx.save();
    painter(ctx, width, height, t, theme);
    ctx.restore();
  }

  let last = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!motion) return;
    if (now - last < 33) return; // ~30fps is plenty for a wallpaper
    last = now;
    draw((now - start) / 1000);
  }

  resize();
  window.addEventListener("resize", resize);
  if (motion) raf = requestAnimationFrame(loop);

  return {
    setTheme(next) {
      theme = themeById(next);
      if (!motion) draw(1.5);
    },
    setWallpaper(next) {
      if (!PAINTERS[next]) return;
      wallpaper = next;
      starCache = null;
      nodeCache = null;
      draw(1.5);
    },
    setMotion(next) {
      motion = next;
      cancelAnimationFrame(raf);
      if (motion) {
        start = performance.now();
        raf = requestAnimationFrame(loop);
      } else {
        draw(1.5);
      }
    },
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      canvas.remove();
      overlay.remove();
    },
  };
}

/** Paint a still frame of a wallpaper into a small canvas (settings previews). */
export function previewWallpaper(canvas, id, themeId, time = 1.9) {
  const painter = PAINTERS[id] || paintAurora;
  const theme = themeById(themeId);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth || 160;
  const height = canvas.clientHeight || 100;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  starCache = null;
  nodeCache = null;
  painter(ctx, width, height, time, theme);
}
