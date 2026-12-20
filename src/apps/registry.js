/**
 * Veltrion OS — application registry.
 *
 * Every app is a lazily-imported module exporting `mount(ctx)` and returning an
 * optional cleanup function. Installed marketplace apps reuse the same shape
 * through the runtime dispatcher, so the shell does not care where an app came
 * from.
 */

export const APPS = [
  {
    id: "files",
    name: "Files",
    icon: "files",
    color: "#22d3ee",
    category: "System",
    pinned: true,
    description: "Browse the virtual filesystem",
    window: { width: 900, height: 580 },
    load: () => import("./files.js"),
  },
  {
    id: "browser",
    name: "Veltriax",
    icon: "browser",
    color: "#6366f1",
    category: "Network",
    pinned: true,
    description: "Wisp-powered web browser",
    window: { width: 1080, height: 700 },
    load: () => import("./browser.js"),
  },
  {
    id: "marketplace",
    name: "Marketplace",
    icon: "marketplace",
    color: "#f472b6",
    category: "System",
    pinned: true,
    description: "Import repos, write apps",
    window: { width: 980, height: 660 },
    load: () => import("./marketplace.js"),
  },
  {
    id: "terminal",
    name: "Terminal",
    icon: "terminal",
    color: "#34d399",
    category: "Developer",
    pinned: true,
    description: "Shell with runtimes",
    window: { width: 820, height: 520 },
    load: () => import("./terminal.js"),
  },
  {
    id: "editor",
    name: "Text Editor",
    icon: "editor",
    color: "#fbbf24",
    category: "Developer",
    pinned: true,
    description: "Write and run code",
    window: { width: 880, height: 600 },
    load: () => import("./editor.js"),
  },
  {
    id: "calculator",
    name: "Calculator",
    icon: "calculator",
    color: "#a855f7",
    category: "Utilities",
    pinned: true,
    description: "Scientific calculator",
    window: { width: 330, height: 540, minWidth: 300, minHeight: 460 },
    load: () => import("./calculator.js"),
  },
  {
    id: "settings",
    name: "Settings",
    icon: "settings",
    color: "#94a3b8",
    category: "System",
    pinned: true,
    description: "Themes, account, browser",
    window: { width: 900, height: 640 },
    load: () => import("./settings.js"),
  },
  {
    id: "taskmanager",
    name: "Task Manager",
    icon: "taskmanager",
    color: "#fb7185",
    category: "System",
    description: "Processes and memory",
    window: { width: 760, height: 520 },
    load: () => import("./taskmanager.js"),
  },
  {
    id: "ai",
    name: "Veltrion AI",
    icon: "psychology",
    color: "#c084fc",
    category: "AI",
    pinned: true,
    description: "Qwen 3 0.6B, running on this device",
    window: { width: 900, height: 660 },
    load: () => import("./ai.js"),
  },
  {
    id: "solitaire",
    name: "Solitaire",
    icon: "solitaire",
    color: "#22c55e",
    category: "Games",
    description: "Klondike with click-to-move and double-click to the foundation",
    window: { width: 700, height: 660 },
    load: () => import("./games/solitaire.js"),
  },
  {
    id: "mahjong",
    name: "Mahjong",
    icon: "mahjong",
    color: "#3b82f6",
    category: "Games",
    description: "Tile-matching solitaire on stacked turtle layers",
    window: { width: 620, height: 640 },
    load: () => import("./games/mahjong.js"),
  },
  {
    id: "minesweeper",
    name: "Minesweeper",
    icon: "minesweeper",
    color: "#f59e0b",
    category: "Games",
    description: "Nine by nine, ten mines, flags on the right click",
    window: { width: 380, height: 460 },
    load: () => import("./games/minesweeper.js"),
  },
  {
    id: "snake",
    name: "Snake",
    icon: "snake",
    color: "#4ade80",
    category: "Games",
    description: "The other classic, on a 22×22 board",
    window: { width: 620, height: 720 },
    load: () => import("./games/snake.js"),
  },
  {
    id: "g2048",
    name: "2048",
    icon: "g2048",
    color: "#fbbf24",
    category: "Games",
    description: "Slide, merge, and try to reach the tile",
    window: { width: 480, height: 620 },
    load: () => import("./games/g2048.js"),
  },
  {
    id: "studio",
    name: "Code Studio",
    icon: "studio",
    color: "#38bdf8",
    category: "Developer",
    description: "Python, Lua, Luau, JS, HTML",
    window: { width: 1000, height: 660 },
    load: () => import("./studio.js"),
  },
  {
    id: "media",
    name: "Gallery",
    icon: "image",
    color: "#f59e0b",
    category: "Media",
    description: "View images and files",
    window: { width: 820, height: 580 },
    load: () => import("./media.js"),
  },
  {
    id: "paint",
    name: "Paint",
    icon: "paint",
    color: "#f472b6",
    category: "Media",
    description: "Draw and save PNGs",
    window: { width: 1000, height: 660 },
    load: () => import("./paint.js"),
  },
  {
    id: "about",
    name: "About",
    icon: "about",
    color: "#c084fc",
    category: "System",
    description: "Version, credits, shortcuts",
    window: { width: 720, height: 620 },
    load: () => import("./about.js"),
  },
];

export const APP_CATEGORIES = [...new Set(APPS.map((app) => app.category))];

export function getAppDef(id) {
  return APPS.find((app) => app.id === id) || null;
}

export function pinnedApps() {
  return APPS.filter((app) => app.pinned);
}

export function searchApps(query) {
  const q = query.trim().toLowerCase();
  if (!q) return APPS;
  return APPS.filter(
    (app) =>
      app.name.toLowerCase().includes(q) ||
      app.description.toLowerCase().includes(q) ||
      app.category.toLowerCase().includes(q),
  );
}

/* Colour helpers used by generated app icons. */
export const APP_COLORS = [
  "#22d3ee",
  "#a855f7",
  "#f472b6",
  "#fbbf24",
  "#34d399",
  "#60a5fa",
  "#fb7185",
  "#a3e635",
  "#f59e0b",
  "#8b5cf6",
];

export function colorFor(seed = "") {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) % 9973;
  return APP_COLORS[hash % APP_COLORS.length];
}
