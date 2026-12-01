export const VERSION = {
  name: "Veltrion OS",
  short: "0.1 beta",
  full: "Beta 0.1 (build 010)",
  kernel: "veltrion-neon 0.1.0-beta",
  released: "2026-11-30",
};

export const SHORTCUTS = [
  ["Super / Ctrl+K", "Open the launcher"],
  ["Ctrl+Alt+L", "Lock the desktop"],
  ["Alt+Tab", "Cycle windows"],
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
