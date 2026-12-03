export const VERSION = {
  name: "Veltrion OS",
  short: "0.2 beta",
  full: "Beta 0.2 (build 0200)",
  kernel: "veltrion-neon 0.2.0-beta",
  released: "2026-11-30",
};

export const SHORTCUTS = [
  ["Super / Ctrl+K", "Open the launcher"],
  ["Ctrl+Alt+L", "Lock the desktop"],
  ["Alt+Tab", "Cycle windows"],
  ["Alt+P", "Keep the focused window on top"],
  ["Ctrl+W", "Close the focused window"],
  ["Ctrl+S", "Save in the editor"],
  ["Ctrl+Enter", "Run code in the studio"],
  ["Ctrl+L", "Focus the browser address bar"],
  ["Ctrl+T", "New browser tab"],
  ["Esc", "Close menus and panels"],
];

export const FEATURES = [
  {
    title: "Windowed desktop",
    body: "Drag, resize, snap to edges, minimise and maximise. Every app is a real window with its own state.",
    icon: "layers",
  },
  {
    title: "Marketplace",
    body: "Import any public GitHub repository as an app, or publish whatever you write in the Code Studio.",
    icon: "marketplace",
  },
  {
    title: "Veltriax browser",
    body: "A wisp-powered browser with Scramjet rewriting, relay autodetection and real cookie support.",
    icon: "browser",
  },
  {
    title: "Eight runtimes",
    body: "Python (Pyodide), Lua 5.3, Luau, JavaScript, Node.js, HTML, HTML+CSS+JS bundles and Markdown.",
    icon: "studio",
  },
  {
    title: "Recovery key",
    body: "Clear your cookies and the key still rebuilds your profile — passwords are hashed, never stored.",
    icon: "key",
  },
  {
    title: "Virtual filesystem",
    body: "An IndexedDB filesystem shared by Files, the editor, the terminal and every installed app.",
    icon: "files",
  },
];

export const CHANGELOG = [
  {
    version: "0.2 beta",
    date: "2026-12-01",
    notes: [
      "Drag files or whole folders from your computer onto the desktop and they land in ~/Uploads, folder structure intact, with an Open action on the toast.",
      "Keep on top: the pin button in every titlebar, or Alt+P, floats a window above the rest until it is unpinned.",
      "Desktop shortcuts can be dragged into any order, and the order is remembered.",
    ],
  },
  {
    version: "0.1.5.2 beta",
    date: "2026-12-01",
    notes: [
      "Deprecation sweep: the build and dev server no longer print a single warning.",
      "Vite 8 pre-bundles with Rolldown, so the deprecated optimizeDeps.esbuildOptions is gone instead of warning on every run.",
      "The menu and store helpers are imported once, not both statically and dynamically — no more [INEFFECTIVE_DYNAMIC_IMPORT] in the build.",
      "Pyodide ships 314.0.8, as declared; nothing in the tree references an older build.",
    ],
  },
  {
    version: "0.1.5.1 beta",
    date: "2026-12-01",
    notes: ["Patch on 0.1.5: version strings line up across the terminal, Settings, the boot card and the About panel."],
  },
  {
    version: "0.1.5 beta",
    date: "2026-11-30",
    notes: [
      "Exit locations in Veltriax: pick a city and the browser's geolocation, timezone and Intl answers follow it, while the wisp relay decides the address the network sees.",
      "The location chip sits in the toolbar next to the relay and site chips; the panel lists every preset with its UTC offset.",
    ],
  },
  {
    version: "0.1 beta",
    date: "2026-11-30",
    notes: [
      "First public beta. The shell is feature-complete: window manager, desks, session restore, home screen.",
      "Marketplace installs straight from GitHub and runs multi-file repos, or flattens them to one index.html.",
      "Veltriax browses the real web over a wisp relay, with per-site cookies and a transport switch.",
      "Eight language runtimes run in the tab: JavaScript, Node.js, Python, Lua, Luau, TypeScript, HTML/CSS and Markdown.",
      "Deploys to GitHub Pages under a project subfolder as well as to a Node server at the root.",
    ],
  },
];
