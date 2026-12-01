/**
 * Paint — a real canvas editor.
 *
 * Brush, eraser, line, rectangle, ellipse, flood fill and eyedropper on a
 * scaled canvas, with undo/redo, zoom-free pointer scaling for high-DPI
 * screens, and PNG export straight into /Pictures on the virtual filesystem.
 */
import { h, svg, formatBytes } from "../core/dom.js";
import { icon } from "../core/icons.js";
import * as fs from "../core/fs.js";

const TOOLS = [
  { id: "brush", label: "Brush", glyph: "brush" },
  { id: "eraser", label: "Eraser", glyph: "eraser" },
  { id: "line", label: "Line", glyph: "line" },
  { id: "rect", label: "Rectangle", glyph: "rect" },
  { id: "ellipse", label: "Ellipse", glyph: "ellipse" },
  { id: "fill", label: "Fill", glyph: "fill" },
  { id: "pick", label: "Pick colour", glyph: "picker" },
];

const PALETTE = [
  "#ffffff",
  "#a3a3a3",
  "#0f172a",
  "#ef4444",
  "#f97316",
  "#facc15",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#fb7185",
];

const TOOL_ICONS = {
  brush:
    '<path d="M4 20c2.5 0 4-1.2 4-3.5S6.8 13 5.5 13C3.8 13 3 14.6 3 17v3h1Z"/><path d="M9.5 16.5 19 7a2.1 2.1 0 0 0-3-3l-9.5 9.5"/>',
  eraser:
    '<path d="M4 16.5 12 8.5l6.5 6.5-4 4H8Z"/><path d="M9 12 15.5 5.5a1.8 1.8 0 0 1 2.5 0l2 2a1.8 1.8 0 0 1 0 2.5L13.5 16.5"/>',
  line: '<path d="M4 20 20 4"/><circle cx="4" cy="20" r="1.6"/><circle cx="20" cy="4" r="1.6"/>',
  rect: '<rect x="4" y="5" width="16" height="14" rx="2"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8" ry="6.5"/>',
  fill: '<path d="M5 13 12 6l6 6-6 6Z"/><path d="M19 15c1.4 1.8 2 2.8 2 3.6a2 2 0 1 1-4 0c0-.8.6-1.8 2-3.6Z"/>',
  picker: '<path d="m5 19 1-4 8-8 3 3-8 8-4 1Z"/><path d="m15.5 4.5 4 4"/>',
};

export async function mount({ body, desktop, args, win }) {
  const canvas = h("canvas", { class: "paint-canvas", width: 1280, height: 760 });
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  let tool = "brush";
  let color = "#3b82f6";
  let size = 6;
  let history = [];
  let future = [];
  let drawing = null;
  let dirty = false;
  let savedPath = null;

  /* ------------------------------------------------------------- surface --- */
  const surface = h("div", { class: "paint-surface" }, canvas);
  const status = h("div", { class: "app-status" }, h("span", {}, "ready"), h("span", { class: "spacer" }), h("span", {}, "1280 × 760"));

  /* ------------------------------------------------------------- history --- */
  function snapshot() {
    try {
      history.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (history.length > 24) history.shift();
      future = [];
    } catch {
      /* tainted canvas — nothing to undo */
    }
  }

  function restore(image) {
    ctx.putImageData(image, 0, 0);
  }

  function undo() {
    const previous = history.pop();
    if (!previous) return;
    try {
      future.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    } catch {
      /* ignore */
    }
    restore(previous);
    paintStatus();
  }

  function redo() {
    const next = future.pop();
    if (!next) return;
    try {
      history.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    } catch {
      /* ignore */
    }
    restore(next);
    paintStatus();
  }

  /* --------------------------------------------------------------- tools --- */
  function pointAt(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function floodFill(x, y, hex) {
    const width = canvas.width;
    const height = canvas.height;
    const startX = Math.round(x);
    const startY = Math.round(y);
    if (startX < 0 || startY < 0 || startX >= width || startY >= height) return;

    const image = ctx.getImageData(0, 0, width, height);
    const data = image.data;
    const target = (startY * width + startX) * 4;
    const goal = [data[target], data[target + 1], data[target + 2], data[target + 3]];
    const fill = hexToRgb(hex);
    if (goal[0] === fill[0] && goal[1] === fill[1] && goal[2] === fill[2] && goal[3] === 255) return;

    const stack = [[startX, startY]];
    const seen = new Uint8Array(width * height);
    while (stack.length) {
      const [cx, cy] = stack.pop();
      if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
      const index = cy * width + cx;
      if (seen[index]) continue;
      seen[index] = 1;
      const offset = index * 4;
      if (Math.abs(data[offset] - goal[0]) > 24 || Math.abs(data[offset + 1] - goal[1]) > 24) continue;
      if (Math.abs(data[offset + 2] - goal[2]) > 24 || Math.abs(data[offset + 3] - goal[3]) > 24) continue;
      data[offset] = fill[0];
      data[offset + 1] = fill[1];
      data[offset + 2] = fill[2];
      data[offset + 3] = 255;
      stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
    ctx.putImageData(image, 0, 0);
  }

  function hexToRgb(hex) {
    const value = hex.replace("#", "");
    const full = value.length === 3 ? value.split("").map((part) => part + part).join("") : value;
    return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
  }

  function rgbToHex(r, g, b) {
    return `#${[r, g, b].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
  }

  function pick(x, y) {
    const data = ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
    color = rgbToHex(data[0], data[1], data[2]);
    setColor(color);
    tool = "brush";
    renderTools();
  }

  function beginStroke(event) {
    if (event.button !== 0) return;
    canvas.setPointerCapture?.(event.pointerId);
    const point = pointAt(event);
    snapshot();
    dirty = true;

    if (tool === "pick") {
      pick(point.x, point.y);
      return;
    }
    if (tool === "fill") {
      floodFill(point.x, point.y, color);
      paintStatus();
      return;
    }

    drawing = { start: point, last: point };
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = tool === "eraser" ? "rgba(0,0,0,1)" : color;
    ctx.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
    ctx.lineWidth = tool === "eraser" ? size * 2 : size;

    if (tool === "brush" || tool === "eraser") {
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      ctx.lineTo(point.x + 0.01, point.y + 0.01);
      ctx.stroke();
    } else {
      drawing.baseline = ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
  }

  function moveStroke(event) {
    if (!drawing) return;
    const point = pointAt(event);

    if (tool === "brush" || tool === "eraser") {
      ctx.beginPath();
      ctx.moveTo(drawing.last.x, drawing.last.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
      drawing.last = point;
      return;
    }

    /* Shape tools redraw on top of the snapshot taken when the drag started. */
    if (drawing.baseline) restore(drawing.baseline);
    ctx.beginPath();
    if (tool === "line") {
      ctx.moveTo(drawing.start.x, drawing.start.y);
      ctx.lineTo(point.x, point.y);
    } else if (tool === "rect") {
      ctx.rect(drawing.start.x, drawing.start.y, point.x - drawing.start.x, point.y - drawing.start.y);
    } else if (tool === "ellipse") {
      const rx = Math.abs(point.x - drawing.start.x) / 2;
      const ry = Math.abs(point.y - drawing.start.y) / 2;
      const cx = (point.x + drawing.start.x) / 2;
      const cy = (point.y + drawing.start.y) / 2;
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    }
    ctx.stroke();
  }

  function endStroke() {
    if (!drawing) return;
    drawing = null;
    ctx.globalCompositeOperation = "source-over";
    paintStatus();
  }

  canvas.addEventListener("pointerdown", beginStroke);
  canvas.addEventListener("pointermove", moveStroke);
  canvas.addEventListener("pointerup", endStroke);
  canvas.addEventListener("pointercancel", endStroke);
  canvas.addEventListener("pointerleave", endStroke);

  /* ---------------------------------------------------------------- chrome --- */
  const toolHost = h("div", { class: "paint-tools" });
  function renderTools() {
    toolHost.replaceChildren(
      ...TOOLS.map((item) =>
        h(
          "button",
          {
            class: `paint-tool${tool === item.id ? " active" : ""}`,
            type: "button",
            title: item.label,
            "aria-label": item.label,
            onclick: () => {
              tool = item.id;
              renderTools();
            },
          },
          svg("0 0 24 24", TOOL_ICONS[item.glyph], { class: "glyph", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round" }),
        ),
      ),
    );
  }

  const sizeValue = h("span", { class: "paint-size-value" }, `${size}px`);
  const sizeInput = h("input", {
    class: "paint-size",
    type: "range",
    min: "1",
    max: "64",
    step: "1",
    value: String(size),
    "aria-label": "Brush size",
    oninput: (event) => {
      size = Number(event.target.value);
      sizeValue.textContent = `${size}px`;
    },
  });

  const swatchHost = h("div", { class: "paint-swatches" });
  const colorInput = h("input", {
    class: "paint-color",
    type: "color",
    value: color,
    "aria-label": "Colour",
    oninput: (event) => setColor(event.target.value),
  });

  function setColor(value) {
    color = value;
    colorInput.value = value;
    for (const swatch of swatchHost.children) {
      swatch.classList.toggle("active", swatch.dataset.color.toLowerCase() === value.toLowerCase());
    }
  }

  swatchHost.append(
    ...PALETTE.map((hex) =>
      h("button", {
        class: "paint-swatch",
        type: "button",
        title: hex,
        "data-color": hex,
        style: { background: hex },
        onclick: () => {
          setColor(hex);
          tool = "brush";
          renderTools();
        },
      }),
    ),
  );

  const undoBtn = h("button", { class: "icon-btn", type: "button", title: "Undo (Ctrl+Z)", "aria-label": "Undo", onclick: () => undo() }, icon("back"));
  const redoBtn = h("button", { class: "icon-btn", type: "button", title: "Redo (Ctrl+Shift+Z)", "aria-label": "Redo", onclick: () => redo() }, icon("forward"));
  const clearBtn = h(
    "button",
    {
      class: "icon-btn",
      type: "button",
      title: "Clear the canvas",
      "aria-label": "Clear",
      onclick: () => {
        snapshot();
        clearCanvas();
        dirty = true;
        paintStatus();
      },
    },
    icon("trash"),
  );
  const openBtn = h("button", { class: "icon-btn", type: "button", title: "Open an image from /Pictures", "aria-label": "Open", onclick: () => openPicker() }, icon("folderPlus"));
  const saveBtn = h("button", { class: "btn small primary", type: "button", title: "Save PNG to /Pictures (Ctrl+S)", onclick: () => save() }, icon("download"), "Save PNG");

  const toolbar = h(
    "div",
    { class: "app-toolbar paint-toolbar" },
    toolHost,
    h("div", { class: "paint-divider" }),
    swatchHost,
    colorInput,
    h("div", { class: "paint-divider" }),
    sizeInput,
    sizeValue,
    h("div", { class: "spacer" }),
    h("div", { class: "paint-actions" }, undoBtn, redoBtn, clearBtn, openBtn, saveBtn),
  );

  body.append(h("div", { class: "app-shell paint-app" }, toolbar, surface, status));

  /* ---------------------------------------------------------------- state --- */
  function clearCanvas() {
    ctx.globalCompositeOperation = "source-over";
    const previous = ctx.fillStyle;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = previous;
  }

  function paintStatus() {
    const label = savedPath ? fs.baseName(savedPath) : "untitled.png";
    status.firstChild.textContent = `${label}${dirty ? " · unsaved" : ""}`;
  }

  /* ----------------------------------------------------------------- save --- */
  function canvasBlob() {
    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));
  }

  function nextPath() {
    if (savedPath) return savedPath;
    let index = 1;
    let candidate = `/Pictures/drawing-${index}.png`;
    while (historyIndex.has(candidate) && index < 500) candidate = `/Pictures/drawing-${++index}.png`;
    return candidate;
  }
  let historyIndex = new Set();

  async function refreshIndex() {
    try {
      const entries = await fs.list("/Pictures");
      historyIndex = new Set(entries.map((entry) => entry.path));
    } catch {
      historyIndex = new Set();
    }
  }

  async function save() {
    try {
      await refreshIndex();
      const path = nextPath();
      const blob = await canvasBlob();
      if (!blob) throw new Error("could not encode the canvas");
      await fs.writeFile(path, blob, { mime: "image/png" });
      savedPath = path;
      dirty = false;
      paintStatus();
      desktop.toasts.success("Saved", `${path} · ${formatBytes(blob.size)}`);
    } catch (error) {
      desktop.toasts.error("Could not save", String(error?.message || error));
    }
  }

  /* ----------------------------------------------------------------- open --- */
  async function openPicker() {
    const backdrop = h("div", { class: "modal-backdrop" });
    const grid = h("div", { class: "paint-open-grid" });
    const modal = h(
      "div",
      { class: "modal" },
      h("div", { class: "row between", style: { marginBottom: "12px" } }, h("b", {}, "Open a picture"), h("button", { class: "icon-btn", type: "button", onclick: () => backdrop.remove() }, icon("close"))),
      grid,
    );
    backdrop.append(modal);
    backdrop.addEventListener("pointerdown", (event) => {
      if (event.target === backdrop) backdrop.remove();
    });
    body.append(backdrop);

    const images = [];
    const walk = async (path) => {
      for (const record of await fs.list(path)) {
        if (record.type === "dir") {
          if (record.path.split("/").length < 6) await walk(record.path);
        } else if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(record.name)) {
          images.push(record);
        }
      }
    };
    await walk("/");

    if (!images.length) {
      grid.append(h("div", { class: "hint" }, "No pictures yet — save one and it appears here."));
      return;
    }

    const previews = await Promise.all(
      images.slice(0, 60).map(async (record) => ({ record, src: await fs.readDataUrl(record.path) })),
    );
    grid.append(
      ...previews.map(({ record, src }) =>
        h(
          "button",
          {
            class: "paint-open-item",
            type: "button",
            onclick: async () => {
              backdrop.remove();
              await loadImage(record);
            },
          },
          h("img", { src, alt: record.name, loading: "lazy" }),
          h("span", {}, record.name),
        ),
      ),
    );
  }

  async function loadImage(record) {
    const url = await fs.readDataUrl(record.path);
    const image = new Image();
    image.onload = () => {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const scale = Math.min(canvas.width / image.width, canvas.height / image.height, 1);
      const width = Math.round(image.width * scale);
      const height = Math.round(image.height * scale);
      ctx.drawImage(image, Math.round((canvas.width - width) / 2), Math.round((canvas.height - height) / 2), width, height);
      savedPath = record.path;
      dirty = false;
      paintStatus();
    };
    image.onerror = () => desktop.toasts.error("Could not open", record.name);
    image.src = url;
  }

  /* -------------------------------------------------------------- keyboard --- */
  const onKey = (event) => {
    if (!body.isConnected) return;
    const meta = event.metaKey || event.ctrlKey;
    if (!meta) return;
    const key = event.key.toLowerCase();
    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    }
    if (key === "s") {
      event.preventDefault();
      save();
    }
  };
  window.addEventListener("keydown", onKey);

  /* ----------------------------------------------------------------- init --- */
  clearCanvas();
  renderTools();
  setColor(color);
  paintStatus();

  if (args?.path && (await fs.exists(args.path))) {
    await loadImage({ path: args.path, name: fs.baseName(args.path) });
  }

  win.setTitle("Paint");
  return () => window.removeEventListener("keydown", onKey);
}
