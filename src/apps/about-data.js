export const VERSION = {
  name: "Veltrion OS",
  short: "1.1",
  full: "Veltrion OS 1.1 (build 1100)",
  kernel: "veltrion-neon 1.1.0",
  released: "2026-12-20",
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
  {
    title: "On-device AI",
    body: "Qwen 3 0.6B ships with the desktop: WebGPU when the GPU allows it, WASM when it does not, and nothing you type leaves the tab.",
    icon: "psychology",
  },
  {
    title: "An assistant that reads and sees",
    body: "Ask about a note and Veltrion hands the model the few files that match. Drop in a picture and a vision model describes it — both run in the tab.",
    icon: "image",
  },
  {
    title: "Built-in games",
    body: "Solitaire, Mahjong, Minesweeper, Snake and 2048 are part of the desktop — nothing to install, nothing to download.",
    icon: "solitaire",
  },
];

export const CHANGELOG = [
  {
    version: "1.1",
    date: "2026-12-20",
    notes: [
      "Veltrion AI reads your files: the home folder is indexed inside the tab, and a question about a note, a project or a script is answered from the two or three documents that actually match — with the paths it used shown under the reply, each one a shortcut into the editor.",
      "Veltrion AI sees images: attach a picture from the filesystem, paste one from the clipboard or drop it on the chat, and a vision model (LFM2.5-VL 450M, with FastVLM 0.5B as the smaller option) describes it. Pictures are copied into ~/Pictures and never leave the tab.",
      "The chat grew thumbnails for the picture you staged, a badge on the message that carried it, and source chips under the answer. Data URLs are stripped before a conversation is written to storage, so a long chat cannot fill the quota.",
      "Settings → Veltrion AI gained a vision model picker and a “Read my files” switch, so the assistant only reads the folder when you say so.",
      "2048 joins the games shelf: slide with the arrow keys, swipe or the pad, one undo step, a 2048 tile you can keep playing past, and a best score that survives a reload.",
    ],
  },
  {
    version: "1.0",
    date: "2026-12-20",
    notes: [
      "Veltrion AI: Qwen 3 0.6B runs inside the tab. WebGPU when the GPU exposes FP16, WASM when it does not, with SmolLM2 135M for machines that cannot hold 0.6B. The engine is vendored with the OS — only the weights come from Hugging Face, once, and they answer offline afterwards.",
      "The assistant streams tokens, folds Qwen's reasoning into a Reasoning block instead of printing it, shows a measured download size from Hugging Face before it starts, saves transcripts into ~/Documents, attaches files from the filesystem, and reports what broke in words that name the cause.",
      "`ai <prompt>` in the terminal runs the same model, and the launcher's first result on any query is now “Ask Veltrion AI”.",
      "Snake joins the games shelf: fixed-step 22×22 board, queued turns so fast hands cannot fold the snake, wall/self deaths, a CSS-drawn overlay and a best score that survives a reload.",
      "Settings grew a Veltrion AI section: default model, persona, creativity, the reasoning toggle and one button that clears downloaded weights.",
    ],
  },
  {
    version: "0.2.5 beta",
    date: "2026-11-30",
    notes: [
      "Three games ship with the desktop: Veltrion Solitaire (Klondike, draw one, unlimited passes), Veltrion Mahjong (144 tiles in a layered turtle with hint and shuffle) and Minesweeper (9×9, first click always safe, right-click flags, timer).",
      "Mahjong uses the real free-tile rule — a tile is playable when nothing sits on top of it and at least one side is open — so the board can always be worked down.",
      "Every icon is now a genuine Material Symbols glyph (rounded, filled) instead of a hand-drawn 1.9px stroke: desktop tiles, launcher, dock, status bar, Files, the marketplace and every app window.",
    ],
  },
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
