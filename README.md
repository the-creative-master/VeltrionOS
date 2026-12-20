# Veltrion OS

**Veltrion OS 1.1** — a desktop that lives in a browser tab: neon window manager, virtual
filesystem, code runtimes for eight languages, a GitHub marketplace, a real proxy
browser (**Veltriax**) that reaches the internet through a wisp relay, four games,
and **Veltrion AI** — Qwen 3 0.6B answering from this tab, on this device, reading
your notes when you ask and describing your pictures when you drop one in.

**Inspired by AnuraOS.** Built from scratch — different shell, different apps,
different engine wiring.

![Veltrion OS desktop](docs/desktop.png)

<p>
  <img src="docs/datepanel.png" alt="Calendar and notification centre" width="49%">
  <img src="docs/shortcuts.png" alt="Keyboard shortcut sheet" width="49%">
</p>

## Run it

```bash
npm install      # also vendors the proxy/runtime bundles into public/
npm run dev      # http://localhost:5173  (hot reload)
npm run build    # static build in dist/
npm start        # http://localhost:8080  (serve the build the way production does)
npm run smoke    # headless jsdom smoke test (setup → desktop → apps → runtimes → AI)
npm run icons    # regenerate src/core/material-icons.js from Material Symbols
```

## Deploy

Veltrion is a single-page app plus a service worker, so it needs **HTTPS** (or
`localhost`) and a path the worker can claim. Two shapes ship.

**A Node server at the root** — the recommended deployment, because the worker
owns `/` and gets the headers a browser OS wants:

```bash
npm ci --ignore-scripts   # skip onnxruntime-node's native postinstall; the
                          # build vendors what the browser actually needs
npm run build
PORT=8080 npm start        # node server.mjs — no dependencies
```

`server.mjs` serves `dist/` with the pieces a browser OS needs: `application/wasm`
for the runtimes, `Service-Worker-Allowed: /` on `sw.js`, revalidation for HTML
and JS, immutable caching for hashed `/assets/*`, brotli/gzip, a SPA fallback for
deep links, `GET`-only handling, path-traversal protection and `/__health` for
platform health checks.

**GitHub Pages (project site)** — Pages serves **`main` / root** here, so the
workflow builds and commits the site straight back into `main`: `npm run build`
emits `dist/`, the run copies it over the repository root (**entry `shell.html`**
becomes the deployed `index.html`, which is why the dev entry is not called
`index.html`), and the commit is published where Pages is already looking. No
second branch and no Pages API call, so it works on repositories whose Pages
settings cannot be changed through the API.

```
Run workflow → npm ci → BASE_PATH=/VeltrionOS/ npm run build → commit dist/ into main → Pages rebuilds
```

Merging to `main` publishes **nothing** — the deploy is a manual `workflow_dispatch`
(Actions → Deploy to GitHub Pages → Run workflow, optionally with a `ref`), so you
can run and test the build first:

```bash
npm run dev                        # http://localhost:5173
npm run build && npm start         # http://localhost:8080, the real production build
```

The site lands at `https://<user>.github.io/<repo>/` because the build learns its
mount from `BASE_PATH`: the worker registers at `/VeltrionOS/`, and every
vendored runtime (`scram/`, `appfs/`, `pyodide/`, `luau/` …) and the proxy route
move with it. `workflow_dispatch` takes a `ref` input, so any branch, tag or
commit can be published without merging it first. Locally:

```bash
BASE_PATH=/VeltrionOS/ npm run build     # trailing slash, matches the repo name
```

A user site (`user.github.io`) or a custom domain keeps the default `/`. The
proxy browser still needs a wisp relay, which is a WebSocket the relay must allow
from the page's origin; if a relay refuses, the relay panel has twelve
alternatives.

**Docker**

```bash
docker build -t veltrion-os .
docker run -p 8080:8080 veltrion-os
```

**Render / Railway / Fly** — point them at this repo. `render.yaml` is included;
Railway and Fly detect the `Dockerfile`, or use `npm ci && npm run build` with
start command `npm start`. Health check path: `/__health`.

**A VPS** — run the unit in `deploy/veltrion.service` and put Caddy
(`deploy/Caddyfile`) or nginx (`deploy/nginx.conf`) in front for TLS. Both sample
configs assume the Node process on `127.0.0.1:8080`.

**Static hosts** — Cloudflare Pages, Netlify, Vercel and GitHub Pages all work at
a root or in a subfolder; set `BASE_PATH` to the mount (`/`, or `/veltrion/`).
Only the Node server can add the `Service-Worker-Allowed` header, but that is
only needed when the worker must reach *above* its own folder.

Verify a deployment the way CI would:

```bash
node scripts/verify-deploy.mjs https://your-host.example   # needs Chromium + puppeteer-core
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
| Code Studio | Write + run HTML, HTML/CSS/JS bundles, JavaScript, Node.js, Python (Pyodide), Lua 5.3 (fengari), Luau (wasm), TypeScript, Markdown — then publish as a desktop app. Opens in the language you asked for (the launcher and marketplace language cards pass it through) and remembers the last one |
| Marketplace | Import any GitHub repo (`owner/repo`, `@branch`, `/subfolder`) as an app, flatten it to one file, or browse curated shelves — with a blunt warning that most repos are not runnable as shipped |
| Terminal | `vsh`: ls/cd/cat/write/mkdir/rm/mv/cp/tree/open/apps/run/py/lua/install/theme/wallpaper/wisp/ps/kill/neofetch |
| Veltriax | Scramjet 1.1 + bare-mux over any wisp relay, with a switchable TLS transport (libcurl.js by default, epoxy if you want speed), multi-tab, 13 relay presets ordered by the community reliability list, bookmarks, history, per-relay latency test and automatic relay failover |
| Settings | Theme accents, six procedural wallpapers, password, recovery key, backup/restore, danger zone |
| Paint | Brush, eraser, line, rectangle, ellipse, flood fill and eyedropper; 12-swatch palette plus a colour picker, brush size, undo/redo, opens any picture from the FS and saves PNGs into `/Pictures` |
| Solitaire | Klondike, draw one, unlimited passes: click-to-pick / click-to-place, double-click sends a card to its foundation, runs travel together, win banner |
| Mahjong | The 144-tile turtle in four offset layers, real free-tile rule, hint, shuffle, pair countdown |
| Minesweeper | 9×9 / 10 mines, first click always safe, flood fill, right-click flags, timer, CSS-drawn reset face |
| Veltrion AI | Qwen 3 0.6B (4-bit ONNX) on WebGPU or WASM, streaming replies, reasoning folded away, personas, **answers grounded in your own files** with the paths it read, **vision** for attached, pasted or dropped images, save a transcript, model manager with measured sizes |
| Snake | 22×22 fixed-tick board, queued turns, on-screen pad, best score remembered |
| 2048 | Slide with arrows/WASD, swipe or the pad; one undo step; the 2048 tile is a milestone, not an ending; best score remembered |
| Others | Calculator (no `eval`), Text Editor, Task Manager, Media, About |

### Imported repos run as real sites

An imported repo is not flattened to its entry page. The whole tree is written
to `/apps/<id>/` with its folders intact and served by the service worker from
`/appfs/<id>/…`, so relative `src`/`href`, ES module imports, `fetch()` and
`url()` in stylesheets all resolve next to the page they belong to. Entry
detection prefers a root `index.html`, then `dist/`, `build/`, `public/`, `www/`
and `src/`, follows `package.json` for Node apps, and the install card warns
before you commit when the chosen page is a bundler shell or points at files the
snapshot does not contain. Root-absolute URLs (`/style.css`, `fetch("/data.json")`)
are rebased onto the app prefix, and if a service worker is unavailable the host
inlines the app's own CSS/JS/images into one document instead of showing a
blank frame.

### One file, no dependencies

The Marketplace can also **install as one file**. `src/apps/marketplace/bundle.js`
walks everything the entry page actually reaches and flattens it into a single
`index.html`:

- stylesheets inline, including nested `@import` and `url()` assets as data URLs
- the ES module graph becomes `data:` module URLs, so `import`/`export` and
  dynamic `import()` still work — with a real scanner, so strings and comments
  never look like syntax
- `import "./style.css"` (the Vite idiom that breaks plain browsers) becomes a
  style injector
- `new URL("./x", import.meta.url)` and `fetch("./data.json")` are re-pointed at
  embedded data, and `public/`, `static/` and `assets/` roots are probed for
  root-relative references
- bare packages (`three`, `@huggingface/transformers`) cannot exist without
  `node_modules`, so they are reported instead of shipped broken

Any installed app can be flattened from its ⋯ menu, and the app toolbar's
package button writes `/home/<user>/Projects/<app>-single.html`. Tested against a
189 MB repo whose `app.js` begins with `import './style.css'`: 37 files became a
12 MB `index.html` that boots on its own.

The shell follows a real desktop rather than a floating dock: a full-width
shelf with a nine-dot launcher, centred app tiles, a running dot under every
open app (a pill under the focused one), hover labels, and a status cluster on
the right — network, volume, battery, stacked clock and profile — that opens a
quick-settings bubble with tiles, sliders, accent swatches and power controls.
Night light is a real display filter; Do not disturb really silences toasts.

Small screens are first-class: below 900px windows open as full-bleed sheets
(no drag/resize), app sidebars collapse into scrollable strips, the launch and
quick-settings panels become full-width sheets, the dock scrolls with a fade
mask, and the setup wizard reflows to one column.

**Home screen.** The desktop is furnished, not empty: shortcuts sit in a column
on the left (Files, Veltriax, Terminal, Text Editor, Paint, Settings to start),
and a widget rail on the right carries the clock and date, a storage meter, the
four most recently changed files under your home folder, and live system
counters with Tasks/Settings buttons. Shortcuts are data — right-click one to
open or remove it, right-click any app in the launcher to add it, and the layout
is stored in `veltrion.desktop.v1`, so it comes back after a reload. The rail
polls the filesystem, so saving in Paint updates storage and recent files
without a refresh; the desktop's own context menu has a **Desktop widgets**
toggle that hides it. On phones the rail folds away and the shortcuts become a
four-column grid.

![The home screen](docs/home.png)

**Files in, from anywhere.** Drag files — or whole folders — from your computer
onto the desktop. A dashed veil says where they are going, the drop handler walks
the `FileSystemEntry` tree, recreates the folder structure under `~/Uploads`, and
renames collisions instead of overwriting. The toast carries an **Open** action
that lands in Files at that folder.

**Keep on top.** Every titlebar has a pin. Pinned windows float above the rest —
focusing something else does not bury them — and `Alt+P` toggles the focused
window. Unpin and it rejoins the ordinary z-order.

**Games that play.** Three of them, because a desktop is not a desktop without
something to do on it. Solitaire is Klondike with draw-one stock, unlimited
passes, double-click to foundation and multi-card runs that move as one.
Mahjong lays 144 tiles over four half-offset layers in the turtle silhouette —
a tile is playable when nothing covers it and at least one of its sides is open,
which is the rule the real game uses, so the board can always be worked down —
plus hint and shuffle when you paint yourself into a corner. Minesweeper keeps
the classic 9×9 / 10-mine board: the first click is always safe, empty regions
flood open, right-click plants a flag, the timer runs and the reset face is drawn
in CSS (`:)`, `x_x`, `B)`) rather than borrowed from an emoji font.

![Solitaire, Mahjong and Minesweeper running at once](docs/games.png)

**An assistant that is actually local.** `public/ai/` carries transformers.js and
the onnxruntime-web build it was compiled against (vendored by
`scripts/vendor.mjs`, version recorded in `ort-version.json`), so the engine is
served by Veltrion rather than a CDN. The weights are the only thing that travels:
Qwen 3 0.6B, `onnx-community/Qwen3-0.6B-ONNX`, in 4-bit — `q4f16` on a GPU that
exposes FP16, `q4` on WebGPU without it and on WASM, with SmolLM2 135M for tabs
that cannot hold 0.6B. They land in Cache Storage once; after that the assistant
answers offline.

Three details carry most of the reliability. The ORT wasm is resolved *through*
transformers, so the wasm can never belong to a different build than the JS that
loads it — that mismatch only shows up after a full model download. Threading is
switched off when the page is not cross-origin isolated, because a static host
sends no COOP/COEP and ORT otherwise fails to spawn its worker pool once the
model is already in memory. And Qwen 3 thinks before it answers: the `<think>`
scratchpad is stripped by re-deriving the visible text from the whole buffer (a
chunk can split the closing tag in half), so no half-tag ever flashes on screen
and the reply is the reply, with a Reasoning block if you want to read the
scratchpad.

Before a byte is downloaded the app asks Hugging Face what the repository
contains, so "~400 MB" becomes a measured number and a wrong repo id is caught
instead of discovered. Failures are translated: a blocked `huggingface.co`, an
OOM kill and a WebGPU refusal each get their own paragraph. The same model is one
command away in the terminal (`ai <prompt>`), and the launcher's first result on
any query is **Ask Veltrion AI**.

**It reads your files.** A 0.6B model cannot hold a filesystem, so the interesting
problem is not the model, it is the two or three documents that belong in front of
it. `src/core/ai/context.js` walks `~/Documents`, `~/Projects` and your home
folder (text only, depth-limited, cached for twelve seconds), ranks them by a
term-frequency score over the words in your question, and cuts an excerpt that
starts where those words appear. The best matches go into the system prompt with
their paths, the reply carries a **Read: ideas.md** chip that opens the file in the
editor, and a question nothing matches is answered from the model alone and says
so. No embeddings: at this size a ranker over a few dozen personal files beats a
vector index that would have to be rebuilt on every save, and it can be tested.

**It sees images.** Attach a picture from the filesystem, paste one from the
clipboard or drop it on the chat: it is copied into `~/Pictures`, shown as a
thumbnail above the composer, and sent to a vision model — LFM2.5-VL 450M by
default, FastVLM 0.5B if you want the smaller one. That is a separate pipeline
(`image-text-to-text`, vision encoder + embedding table + merged decoder) loaded
the first time a picture arrives, with the same quantization ladder and the same
progress bar as the text model. Pictures are base64 in the tab and nowhere else,
and data URLs are stripped before a conversation is written to storage.

<p>
  <img src="docs/ai.png" alt="Veltrion AI" width="49%">
  <img src="docs/ai-models.png" alt="Model panel with measured sizes and machine facts" width="49%">
</p>

<p>
  <img src="docs/ai-vision.png" alt="A dropped image, described on the device" width="49%">
  <img src="docs/ai-sources.png" alt="An answer grounded in the user's own notes, with the file it read" width="49%">
</p>

![The launcher asks the on-device model first](docs/launcher-ai.png)

![Snake](docs/snake.png)

![2048](docs/2048.png)

**Real icons.** Every glyph in the shell is a **Material Symbols** icon — the
rounded, filled 400-weight set — vendored as path data in
`src/core/material-icons.js` and rendered by `icon(name)` through one
`0 -960 960 960` viewBox, so the shapes are identical to Google's and no font or
network request is involved. The module records the source glyph for every entry
(`ICON_SOURCES`), which keeps the hand-drawn stroked set from creeping back in.

**Shortcut order.** Desktop shortcuts can be dragged into any order; the order is
written to `veltrion.desktop.v1` with the shortcuts themselves, so it survives a
reload.

**Desks.** Virtual workspaces live in the window manager: each window belongs to
one, and switching desks parks the others instead of closing them. The shelf has
a desk chip; `Ctrl+Alt+←/→` cycles, `Ctrl+Alt+1…6` jumps, `Ctrl+Alt+Shift+←/→`
sends the focused window to the next desk and `Ctrl+Alt+N` creates one.

**Window snapping.** `Super + ←/→` tiles the focused window into a half,
`Super + ↑` maximizes and `Super + ↓` restores. Tapping `Super` on its own still
opens the launcher — the panel waits for the key release, so a combo never
flashes it first.

![Two snapped windows](docs/snap.png)

**Session.** The windows on screen are written to `veltrion.session.v1` a moment
after anything changes — opening, closing, moving, resizing, minimising — and
reopened on the next load with the same geometry, the same minimise state and
the app's launch arguments (Files comes back at the folder it was showing). It
survives a reload, a lock and a crash; Settings → System → Session turns it off
or forgets the saved layout.

![Session restored after a reload](docs/session.png)

**Exit locations.** A proxied request leaves from the **wisp relay's** address, so
the relay is what a site sees on the network. Veltriax also answers the browser's
own questions — the toolbar's location chip opens a list of ten cities, and
picking one rewrites `navigator.geolocation`, `Date.prototype.getTimezoneOffset`
and `Intl.DateTimeFormat().resolvedOptions().timeZone` inside every proxied
frame, which is same-origin and therefore reachable. The network address and the
scripted answers then agree instead of contradicting each other. It is a
per-session setting in `veltrion.settings`, listed with each city's UTC offset,
and can be switched off with one checkbox.

![Exit locations](docs/location.png)

**Proxy transports.** Scramjet only rewrites URLs — the TLS client that actually
opens the connection is a bare-mux transport, and it decides whether a site
loads. Epoxy is a Rust HTTP/2 client: fast, but big sites (YouTube, Cloudflare)
reset its streams with `PROTOCOL_ERROR`. The browser therefore ships
**libcurl.js** as the default transport, which uses curl's own HTTP stack and TLS
fingerprint, and keeps epoxy as a one-click alternative in the relay panel
(and in Settings → Browser). A page that fails on one transport is retried once
on the other automatically.

![Relay panel with the transport switch](docs/relay.png)

![Paint](docs/paint.png)

**Downloads.** Scramjet intercepts responses that are clearly files
(`content-disposition: attachment`, or a non-document MIME type) and hands them
to the app instead of navigating to them. Veltriax writes them straight into
`/Downloads` on the virtual filesystem with their original MIME type, so they
open in Files like anything else, and a toast names the file and size.

**Speed and recovery.** Relay probes are raced three at a time, so a dead relay
costs one timeout instead of one per server; the engine and transport are warmed
when the browser mounts, so the first address you type does not pay for the
download; and a failing page walks a short ladder — lightweight site, other
transport, next relay — before it stops and asks you to pick one.

**Cookies.** The proxy keeps its own cookie jar — Scramjet's `$scramjet`
IndexedDB record, keyed `domain@path@name` — so a sign-in survives reloads and
new tabs. The **site chip** in the toolbar opens the per-site panel: a cookie
switch, the number of cookies stored for that host, and a clear button. Turning
the switch off empties that site's jar immediately *and* after every page load,
which is enforced by rewriting the jar and telling the service worker to drop
its in-memory copy. Settings → Browser has a global “Remember cookies” switch
(off = a clean jar every time the browser opens) and a “Clear jar now” button.

![Per-site cookie panel](docs/site-panel.png)

**Blocked pages.** Big sites answer proxy traffic with a *“blocked by network
security”* page. Both common wordings are recognised, on load and again at 0.5 s
and 1.6 s (some pages draw the notice late), and answered with the only two
things this browser actually controls:

1. the **TLS fingerprint** — libcurl's reads as a script to a bot filter, the
   browser's does not, so a block is first retried on the browser-native
   transport (epoxy);
2. the **address** — the relay's IP is usually the real reason, so the page is
   then retried on the next relay from the preset list, up to three.

Recovery is throttled to one action per tab every three seconds so a dead relay
cannot turn it into a loop. When the relays run out, the browser stops, keeps
the block page visible and explains the situation in a banner with “Relay
settings” and “Retry” buttons.

**Calendar and notifications.** The clock on the shelf is its own target: it
opens a month calendar with today marked plus a notification centre. Toasts fade
on their own but stay in that list until you dismiss or clear them, so nothing
important disappears while you are looking elsewhere.

Keyboard: `Super` / `Ctrl+Space` launcher, `Alt+Tab` cycle, `Ctrl+W` close,
`Alt+F4` close or power menu, `Ctrl+/` shortcut sheet, `Ctrl+Alt+L` lock,
`Ctrl+Alt+T` terminal, `Ctrl+S` save and `Ctrl+Enter` run in Studio.

## How it fits together

- `src/core` — DOM helpers, icons, IndexedDB store, PBKDF2 accounts, VFS, window manager.
- `src/shell` — desktop session: wallpaper, taskbar, launcher, quick settings, lock screen, toasts.
- `src/apps` — every built-in app is a lazily loaded ES module; `src/apps/runtimes` holds the language backends.
- `public/sw.js` — service worker: `/scram/service/*` (proxy — it loads the scramjet config from IndexedDB before routing, because the message the controller posts only reaches the worker's own field, not the rewriter), `/appfs/<id>/*` (installed apps), `/vfs/<path>` (raw files with correct MIME).
- `public/{scram,baremux,epoxy,libcurl,pyodide,luau,fengari}` — vendored by `scripts/vendor.mjs`, kept out of the app bundle. `public/libcurl/veltrion.mjs` is a thin adapter: bare-mux 2.x passes request headers as an object and expects response headers as a record, while the released transport iterates both as pairs.

Everything is local: no server, no accounts service. Data lives in IndexedDB,
the UI state in localStorage, and the password only as a PBKDF2-SHA256 verifier
(160k iterations). Export a `.veltrion.json` backup from Settings to move it.
