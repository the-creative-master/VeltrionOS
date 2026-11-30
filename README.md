# Veltrion OS

A desktop that lives in a browser tab: neon window manager, virtual filesystem,
code runtimes for eight languages, a GitHub marketplace and a real proxy browser
(**Veltriax**) that reaches the internet through a wisp relay.

**Inspired by AnuraOS.** Built from scratch — different shell, different apps,
different engine wiring.

## Run it

```bash
npm install      # also vendors the proxy/runtime bundles into public/
npm run dev      # http://localhost:5173
npm run build    # static build in dist/
npm run smoke    # headless jsdom smoke test (setup → desktop → apps → runtimes)
```

First launch plays a WebGL boot sequence, then the setup wizard asks for an
accent, a wallpaper, a username and a password. It ends by handing you a
recovery key (`VELT-XXXXX-XXXXX-XXXXX`) plus a one-year cookie beacon, so a
cleared browser is annoying but never fatal: type the key on the lock screen
and the profile comes back.

## What's inside

| App | What it does |
| --- | --- |
| Files | Browse the virtual FS (`/home/<user>`), open anything, HTML/JS run in place |
| Code Studio | Write + run HTML, HTML/CSS/JS bundles, JavaScript, Node.js, Python (Pyodide), Lua 5.3 (fengari), Luau (wasm), TypeScript, Markdown — then publish as a desktop app |
| Marketplace | Import any GitHub repo (`owner/repo`, `@branch`, `/subfolder`) as an app, or browse curated shelves |
| Terminal | `vsh`: ls/cd/cat/write/mkdir/rm/mv/cp/tree/open/apps/run/py/lua/install/theme/wallpaper/wisp/ps/kill/neofetch |
| Veltriax | Scramjet 1.1 + bare-mux/epoxy over any wisp relay, multi-tab, 14 relay presets, bookmarks, history, live relay probe |
| Settings | Theme accents, six procedural wallpapers, password, recovery key, backup/restore, danger zone |
| Others | Calculator (no `eval`), Text Editor, Task Manager, Media, About |

Small screens are first-class: below 900px windows open as full-bleed sheets
(no drag/resize), app sidebars collapse into scrollable strips, the launch and
quick-settings panels become full-width sheets, the dock scrolls with a fade
mask, and the setup wizard reflows to one column.

Keyboard: `Super` / `Ctrl+Space` launcher, `Alt+Tab` cycle, `Ctrl+W` close,
`Ctrl+Alt+L` lock, `Ctrl+S` save and `Ctrl+Enter` run in Studio.

## How it fits together

- `src/core` — DOM helpers, icons, IndexedDB store, PBKDF2 accounts, VFS, window manager.
- `src/shell` — desktop session: wallpaper, taskbar, launcher, quick settings, lock screen, toasts.
- `src/apps` — every built-in app is a lazily loaded ES module; `src/apps/runtimes` holds the language backends.
- `public/sw.js` — service worker: `/scram/service/*` (proxy), `/appfs/<id>/*` (installed apps), `/vfs/<path>` (raw files with correct MIME).
- `public/{scram,baremux,epoxy,pyodide,luau,fengari}` — vendored by `scripts/vendor.mjs`, kept out of the app bundle.

Everything is local: no server, no accounts service. Data lives in IndexedDB,
the UI state in localStorage, and the password only as a PBKDF2-SHA256 verifier
(160k iterations). Export a `.veltrion.json` backup from Settings to move it.
