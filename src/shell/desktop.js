/**
 * Veltrion OS — the desktop session.
 *
 * Owns the wallpaper, the window manager, the shelf, the launcher and the
 * session lifecycle (lock / sign out / restart / shut down). Apps get a single
 * `ctx` object and never reach into the shell's DOM directly.
 */
import { h, sleep } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { getSettings, saveSettings, getAccount, on, idbAll, idbDelete, emit, WINDOW_SESSION_KEY } from "../core/store.js";
import { applyTheme, mountWallpaper } from "../theme/themes.js";
import { createWindowManager } from "../core/wm.js";
import { createTaskbar } from "./taskbar.js";
import { createLauncher } from "./launcher.js";
import { createQuickPanel, showAccountMenu, showPowerMenu } from "./quickpanel.js";
import { createToasts } from "./notifications.js";
import { createLockScreen } from "./lock.js";
import { createDatePanel } from "./datepanel.js";
import { createShortcuts } from "./shortcuts.js";
import { createHome } from "./home.js";
import { importDrop, hasFiles, uploadsDir } from "../core/host-drop.js";
import { showMenu } from "./menu.js";
import { getAppDef, APPS } from "../apps/registry.js";
import { setSoundEnabled, setVolume, sound } from "../core/sound.js";
import { formatBytes } from "../core/dom.js";
import * as fs from "../core/fs.js";

/* Windows come back after a reload, the way a real session does. */
const SESSION_MAX_AGE = 1000 * 60 * 60 * 72;
const SESSION_MAX_WINDOWS = 12;

export class Desktop {
  constructor(host, { account }) {
    this.host = host;
    this.account = account;
    this.installedApps = [];
    this.volume = 0.4;
    this.brightness = 100;
    this.wispState = { connected: false, url: getSettings().wispUrl };
    this.openWindows = new Map();
    this.restoring = false;
    this.sessionTimer = null;
    this.settings = getSettings();
  }

  /** Files dragged in from the host land in ~/Uploads. */
  watchDrops() {
    let depth = 0;
    const show = () => {
      this.dropVeil.hidden = false;
    };
    const hide = () => {
      depth = 0;
      this.dropVeil.hidden = true;
    };

    this.root.addEventListener("dragenter", (event) => {
      if (!hasFiles(event.dataTransfer)) return;
      event.preventDefault();
      depth += 1;
      show();
    });
    this.root.addEventListener("dragover", (event) => {
      if (!hasFiles(event.dataTransfer)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    });
    this.root.addEventListener("dragleave", (event) => {
      if (!hasFiles(event.dataTransfer)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) hide();
    });
    this.root.addEventListener("drop", async (event) => {
      if (!hasFiles(event.dataTransfer)) return;
      event.preventDefault();
      hide();
      try {
        const result = await importDrop(event.dataTransfer);
        if (!result.files) {
          this.toasts.warn("Nothing came through", "That drop had no files in it.");
          return;
        }
        const label = result.files === 1 ? result.names[0] : `${result.files} files`;
        this.toasts.success(
          result.files === 1 ? "Added to Uploads" : "Added to Uploads",
          `${label} · in ${result.dir}`,
          { actions: [{ label: "Open", onClick: () => this.openApp("files", { path: result.dir }) }] },
        );
        this.home?.refresh?.();
      } catch (error) {
        this.toasts.error("Could not import that", error.message);
      }
    });
  }

  async mount() {
    this.root = h("div", { class: "desktop" });
    this.wallpaperHost = h("div", { class: "wallpaper" });
    this.windowsLayer = h("div", { class: "windows-layer" });
    this.veil = h("div", {
      style: {
        position: "absolute",
        inset: "0",
        background: "#000",
        opacity: "0",
        pointerEvents: "none",
        zIndex: "70",
        transition: "opacity .2s linear",
      },
    });
    this.dropVeil = h(
      "div",
      { class: "drop-veil", hidden: true },
      icon("upload"),
      h("b", {}, "Drop to add them"),
      h("span", {}, `Files land in ${uploadsDir()}`),
    );
    this.root.append(this.wallpaperHost, this.windowsLayer, this.veil, this.dropVeil);
    this.host.append(this.root);
    this.watchDrops();

    applyTheme(this.settings);
    this.wallpaper = mountWallpaper(this.wallpaperHost, this.settings);
    this.home = createHome(this);
    this.root.append(this.home.el);
    this.wm = createWindowManager(this.windowsLayer, this.windowsLayer);
    this.toasts = createToasts(this.root);
    this.taskbar = createTaskbar(this);
    this.root.append(this.taskbar.el);
    this.launcher = createLauncher(this);
    this.quickPanel = createQuickPanel(this);
    this.datePanel = createDatePanel(this);
    this.shortcuts = createShortcuts(this);
    this.installedApps = await this.loadInstalledApps();

    setSoundEnabled(this.settings.sounds);
    setVolume(this.volume);

    this.bindKeys();
    this.bindDesktopMenu();

    const offWindows = on("windows", () => {
      this.taskbar?.renderButtons();
      this.scheduleSessionSave();
    });
    const offApps = on("apps", () => this.home?.refresh());
    const offSettings = on("settings", () => this.applySettings());
    this.cleanupFns = [offWindows, offSettings, offApps];

    if (this.settings.restoreSession !== false) {
      this.restoreSession().catch((error) => console.warn("Veltrion: session restore failed", error));
    }

    if (this.account) {
      const hour = new Date().getHours();
      const greeting = hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
      setTimeout(() => {
        this.toasts.info(
          `${greeting}, ${this.account.displayName || this.account.username}`,
          "Press Super or click the grid for the launcher. Try the Marketplace for apps.",
          { iconName: "rocket", duration: 6500 },
        );
      }, 900);
    }
  }

  /* ------------------------------------------------------------ settings --- */
  applySettings() {
    this.settings = getSettings();
    applyTheme(this.settings);
    this.wallpaper?.setTheme(this.settings.theme);
    this.wallpaper?.setWallpaper(this.settings.wallpaper);
    this.wallpaper?.setMotion(this.settings.wallpaperMotion !== false && !this.settings.reduceMotion);
    setSoundEnabled(this.settings.sounds);
    document.documentElement.classList.toggle("reduce-motion", Boolean(this.settings.reduceMotion));
    document.documentElement.classList.toggle("night-light", Boolean(this.settings.nightLight));
  }

  setBrightness(value) {
    this.brightness = value;
    this.veil.style.opacity = String(Math.max(0, Math.min(0.82, (100 - value) / 118)));
  }

  setVolume(value) {
    this.volume = value;
    setVolume(value);
  }

  /* ---------------------------------------------------------------- apps --- */
  async loadInstalledApps() {
    try {
      const records = await idbAll("apps");
      return records
        .filter((record) => !record.hidden)
        .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } catch {
      return [];
    }
  }

  async refreshInstalled() {
    this.installedApps = await this.loadInstalledApps();
    this.launcher?.onAppsChanged?.();
    emit("apps", this.installedApps);
  }

  resolveApp(id) {
    return getAppDef(id) || this.installedApps.find((app) => app.id === id) || null;
  }

  sessionSafeArgs(args) {
    const safe = {};
    for (const [key, value] of Object.entries(args || {})) {
      if (["string", "number", "boolean"].includes(typeof value)) safe[key] = value;
    }
    return safe;
  }

  /* ------------------------------------------------------------- session --- */
  sessionSnapshot() {
    const windows = this.wm
      .list()
      .filter((win) => win.key && this.resolveApp(win.key))
      .slice(0, SESSION_MAX_WINDOWS)
      .map((win) => ({
        key: win.key,
        args: win.sessionArgs || {},
        geometry: { ...win.geometry },
        minimized: Boolean(win.minimized),
      }));
    return { at: Date.now(), windows };
  }

  scheduleSessionSave() {
    if (this.restoring) return;
    clearTimeout(this.sessionTimer);
    this.sessionTimer = setTimeout(() => this.saveSession(), 600);
  }

  saveSession() {
    if (this.restoring) return;
    try {
      localStorage.setItem(WINDOW_SESSION_KEY, JSON.stringify(this.sessionSnapshot()));
    } catch {
      /* storage full or blocked — a session is a nicety, not a promise */
    }
  }

  async restoreSession() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(WINDOW_SESSION_KEY) || "null");
    } catch {
      return 0;
    }
    if (!saved || !Array.isArray(saved.windows) || !saved.windows.length) return 0;
    if (Date.now() - (saved.at || 0) > SESSION_MAX_AGE) {
      localStorage.removeItem(WINDOW_SESSION_KEY);
      return 0;
    }

    this.restoring = true;
    let opened = 0;
    for (const entry of saved.windows) {
      if (!entry?.key || !this.resolveApp(entry.key)) continue;
      try {
        const win = await this.openApp(entry.key, entry.args || {}, {
          geometry: entry.geometry,
          minimized: entry.minimized,
        });
        if (win) opened++;
      } catch (error) {
        console.warn(`Veltrion: could not reopen ${entry.key}`, error);
      }
    }
    this.restoring = false;
    if (opened) {
      this.toasts.info(
        "Session restored",
        `${opened} window${opened === 1 ? "" : "s"} reopened where you left them.`,
        { iconName: "layers", duration: 5000 },
      );
    }
    this.scheduleSessionSave();
    return opened;
  }

  async openApp(id, args = {}, options = {}) {
    this.home?.show?.();
    const def = this.resolveApp(id);
    if (!def) {
      this.toasts.error("App not found", `No application called “${id}” is installed.`);
      return null;
    }

    const isNative = APPS.some((app) => app.id === id);
    const existing = this.wm.find((win) => win.key === id);
    const multi = !isNative || ["files", "editor", "browser", "media"].includes(id);
    if (existing && !multi && Object.keys(args).length === 0) {
      existing.focus();
      if (existing.minimized) this.wm.restore(existing.id);
      return existing;
    }

    const win = this.wm.open({
      key: id,
      title: def.name || def.title || "Application",
      icon: def.icon || "cube",
      glyph: def.glyph,
      color: def.color,
      width: args.width || def.window?.width || 860,
      height: args.height || def.window?.height || 580,
      minWidth: def.window?.minWidth || 340,
      minHeight: def.window?.minHeight || 240,
      resizable: def.window?.resizable !== false,
      geometry: options.geometry || null,
      minimized: Boolean(options.minimized),
    });

    /* What it takes to reopen this window later: the app and how it was
       launched, never anything that cannot survive a JSON round trip. */
    win.sessionArgs = this.sessionSafeArgs(args);
    win.onGeometry = () => this.scheduleSessionSave();
    this.scheduleSessionSave();

    sound.open?.();

    const ctx = {
      win,
      body: win.body,
      desktop: this,
      args,
      app: def,
      fs,
      toast: this.toasts,
      openApp: (appId, appArgs) => this.openApp(appId, appArgs),
      openPath: (path) => this.openPath(path),
    };

    try {
      const module = isNative ? await def.load() : await import("../apps/apprunner.js");
      const cleanup = await module.mount(ctx);
      win.cleanup = typeof cleanup === "function" ? cleanup : () => {};
    } catch (error) {
      console.error(`Veltrion: failed to launch ${id}`, error);
      win.body.append(
        h(
          "div",
          { class: "empty-state" },
          icon("info"),
          h("div", { style: { fontWeight: 600, color: "var(--text)" } }, "This app failed to start"),
          h("div", { class: "hint", style: { maxWidth: "42ch" } }, String(error?.message || error)),
          h("button", { class: "btn small", type: "button", onclick: () => win.close() }, "Close"),
        ),
      );
    }
    return win;
  }

  launchFromTaskbar(key) {
    const wins = this.wm.list().filter((win) => win.key === key);
    if (!wins.length) {
      this.openApp(key);
      return;
    }
    const active = wins.find((win) => !win.minimized && win.el.classList.contains("is-active"));
    if (active) {
      this.wm.minimize(active.id);
      return;
    }
    const target = wins.find((win) => win.minimized) || wins[wins.length - 1];
    this.wm.restore(target.id);
  }

  /* --------------------------------------------------------------- paths --- */
  async openPath(path) {
    const record = await fs.stat(path);
    if (!record) {
      this.toasts.error("Not found", path);
      return;
    }
    if (record.type === "dir") {
      this.openApp("files", { path });
      return;
    }
    const ext = fs.extensionOf(path);
    if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(ext)) {
      this.openApp("media", { path });
    } else if (ext === "html" || ext === "htm") {
      this.previewHtml(path);
    } else if (["mp3", "wav", "ogg", "mp4", "webm"].includes(ext)) {
      this.openApp("media", { path });
    } else {
      this.openApp("editor", { path });
    }
  }

  async previewHtml(path) {
    const { runHtmlFile } = await import("../apps/runtimes/html.js");
    const win = this.wm.open({
      key: "preview",
      title: fs.baseName(path),
      icon: "browser",
      color: "#38bdf8",
      width: 860,
      height: 600,
    });
    await runHtmlFile({ win, body: win.body, desktop: this, args: { path } });
  }

  /* ---------------------------------------------------------------- shell --- */
  toggleLauncher() {
    this.launcher.toggle();
  }

  showDatePanel() {
    if (this.quickPanel.isOpen()) this.quickPanel.close();
    this.datePanel.toggle();
  }

  showShortcuts() {
    this.shortcuts.toggle();
  }

  showDeskMenu(event) {
    const info = this.wm.deskInfo();
    const items = [];
    for (let index = 0; index < info.count; index++) {
      items.push({
        label: `Desk ${index + 1}`,
        icon: index === info.active ? "check" : "layers",
        onClick: () => this.wm.setDesk(index),
      });
    }
    items.push({ separator: true });
    items.push({ label: "New desk", icon: "plus", onClick: () => this.wm.addDesk() });
    const active = this.wm.activeWindow();
    if (active && info.count > 1) {
      items.push({
        label: "Send window to the next desk",
        icon: "forward",
        onClick: () => this.wm.moveToDesk(active.id, (info.active + 1) % info.count),
      });
    }
    if (info.count > 1) {
      items.push({
        label: `Remove desk ${info.active + 1}`,
        icon: "trash",
        onClick: () => this.wm.removeDesk(),
      });
    }
    const rect = event?.currentTarget?.getBoundingClientRect();
    showMenu(rect ? rect.left : 80, rect ? rect.top - (items.length * 34 + 20) : 200, items);
  }

  showQuickPanel() {
    this.quickPanel.toggle();
  }

  closeQuickPanel() {
    this.quickPanel.close();
  }

  showPowerMenu() {
    showPowerMenu(this);
  }

  showAccountMenu(event) {
    showAccountMenu(this, event);
  }

  bindKeys() {
    this.onKey = (event) => {
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.tagName === "INPUT" ||
          event.target.tagName === "TEXTAREA" ||
          event.target.isContentEditable);

      if (event.key === "Escape") {
        if (this.launcher.isOpen()) this.launcher.close();
        this.quickPanel.close();
        this.datePanel.close();
        this.shortcuts.close();
        return;
      }

      const meta = event.metaKey || event.ctrlKey;
      if (event.key === "Meta") {
        /* A tap of Super opens the launcher on release; Super + key is a combo,
           so window snapping with Super + arrows behaves like a real desktop. */
        this.metaTap = true;
        return;
      }
      this.metaTap = false;
      if (meta && event.key === " " && !typing) {
        event.preventDefault();
        this.toggleLauncher();
        return;
      }
      if (meta && event.altKey && event.key.toLowerCase() === "l") {
        event.preventDefault();
        this.lock();
        return;
      }
      if (meta && event.key.toLowerCase() === "k" && !typing) {
        event.preventDefault();
        this.toggleLauncher();
        return;
      }
      if (event.altKey && !meta && event.key.toLowerCase() === "p" && !typing) {
        event.preventDefault();
        const active = this.wm.activeWindow();
        if (!active) {
          this.toasts.info("Nothing to pin", "Focus a window first — pinning keeps it above the others.");
          return;
        }
        const pinned = this.wm.togglePin(active.id);
        this.toasts.info(
          pinned ? `Pinned ${active.title}` : `Unpinned ${active.title}`,
          pinned ? "It stays above every other window until you unpin it." : "It moves with the focus again.",
        );
        return;
      }
      if (event.altKey && event.key === "F4") {
        event.preventDefault();
        const active = this.wm.activeWindow();
        if (active) active.close();
        else this.showPowerMenu();
        return;
      }
      if (event.altKey && event.key === "Tab") {
        event.preventDefault();
        const list = this.wm.list().filter((win) => !win.minimized);
        if (list.length < 2) return;
        const active = this.wm.activeWindow();
        const index = list.findIndex((win) => win.id === active?.id);
        const next = list[(index + 1) % list.length];
        this.wm.focus(next.id);
      }
      if (meta && event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        const info = this.wm.deskInfo();
        const step = event.key === "ArrowRight" ? 1 : -1;
        const nextDesk = (info.active + step + info.count) % info.count;
        if (event.shiftKey) {
          const active = this.wm.activeWindow();
          if (active) this.wm.moveToDesk(active.id, nextDesk);
          this.wm.setDesk(nextDesk);
        } else {
          this.wm.setDesk(nextDesk);
        }
        return;
      }
      if (meta && !event.altKey && !typing && event.key.startsWith("Arrow")) {
        const active = this.wm.activeWindow();
        if (!active) return;
        const zone =
          event.key === "ArrowLeft" ? "left" : event.key === "ArrowRight" ? "right" : event.key === "ArrowUp" ? "maximize" : "restore";
        event.preventDefault();
        this.wm.snap(active.id, zone);
        return;
      }
      if (meta && event.altKey && /^[1-6]$/.test(event.key)) {
        event.preventDefault();
        const index = Number(event.key) - 1;
        if (index < this.wm.deskInfo().count) this.wm.setDesk(index);
        else while (this.wm.deskInfo().count <= index) this.wm.addDesk();
        return;
      }
      if (meta && event.altKey && event.key.toLowerCase() === "n" && !typing) {
        event.preventDefault();
        const count = this.wm.addDesk();
        this.wm.setDesk(count - 1);
        return;
      }
      if (meta && event.altKey && event.key.toLowerCase() === "t") {
        event.preventDefault();
        this.openApp("terminal");
        return;
      }
      if (meta && event.key === "/") {
        event.preventDefault();
        this.shortcuts.toggle();
        return;
      }
      if (meta && event.key.toLowerCase() === "w" && !typing) {
        const active = this.wm.activeWindow();
        if (active) {
          event.preventDefault();
          active.close();
        }
      }
    };
    this.onKeyUp = (event) => {
      if (event.key !== "Meta" || !this.metaTap) return;
      this.metaTap = false;
      this.toggleLauncher();
    };
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", () => {
      this.metaTap = false;
    });
  }

  bindDesktopMenu() {
    this.root.addEventListener("pointerdown", (event) => {
      if (event.target.closest(".window, .taskbar, .launcher, .quickpanel, .datepanel, .toast, .menu")) return;
      this.quickPanel.close();
      this.datePanel.close();
    });

    this.root.addEventListener("contextmenu", (event) => {
      if (event.target.closest(".window, .taskbar, .launcher, .quickpanel, .toast")) return;
      event.preventDefault();
      showMenu(event.clientX, event.clientY, [
        { label: "Change wallpaper", icon: "image", onClick: () => this.openApp("settings", { section: "appearance" }) },
        { label: "Display settings", icon: "settings", onClick: () => this.openApp("settings") },
        { separator: true },
        { label: "Open terminal", icon: "terminal", onClick: () => this.openApp("terminal") },
        { label: "Open files", icon: "files", onClick: () => this.openApp("files") },
        { separator: true },
        { label: "Minimise all windows", icon: "minimize", onClick: () => this.wm.minimizeAll() },
        {
          label: "Desktop widgets",
          icon: "grid",
          onClick: () => {
            const next = !(getSettings().showWidgets !== false);
            saveSettings({ showWidgets: next });
            this.home?.widgetRail && (this.home.widgetRail.hidden = !next);
            this.toasts.info(next ? "Widgets on" : "Widgets hidden", next ? "The home screen rail is back." : "Right-click the desktop to bring it back.");
          },
        },
        { separator: true },
        { label: "Keyboard shortcuts", icon: "terminal", onClick: () => this.shortcuts.open() },
      ]);
    });
  }

  /* -------------------------------------------------------------- session --- */
  async lock() {
    if (this.lockScreen) return;
    this.launcher.close();
    this.quickPanel.close();
    this.lockScreen = createLockScreen(this, {
      mode: "lock",
      onUnlock: async (result) => {
        this.lockScreen = null;
        sound.unlock?.();
        if (result?.reclaimed) {
          this.account = getAccount();
          this.taskbar?.renderButtons();
        }
        this.toasts.success("Welcome back", "Desktop unlocked.");
      },
    });
    this.root.append(this.lockScreen.el);
  }
  signOut() {
    this.toasts.info("Signing out", "Locking this session.", { duration: 1400 });
    setTimeout(() => this.lock(), 700);
  }

  async restart() {
    this.root.append(
      h(
        "div",
        { class: "shutdown", style: { zIndex: 96 } },
        h("div", { class: "glyph" }, icon("refresh")),
        h("div", { class: "brand" }, "Restarting Veltrion"),
      ),
    );
    await sleep(900);
    location.reload();
  }

  async shutdown() {
    this.root.append(
      h(
        "div",
        { class: "shutdown" },
        h("div", { class: "glyph" }, "V"),
        h("div", { class: "brand" }, "Veltrion halted"),
        h(
          "button",
          {
            class: "btn small",
            type: "button",
            style: { marginTop: "10px" },
            onclick: () => location.reload(),
          },
          "Power on",
        ),
      ),
    );
    await sleep(600);
    for (const win of this.wm.list()) this.wm.close(win.id);
  }

  /* ---------------------------------------------------------------- data --- */
  async uninstallApp(id) {
    await idbDelete("apps", id);
    const root = `/apps/${id}`;
    if (await fs.exists(root)) await fs.remove(root);
    await this.refreshInstalled();
    const win = this.wm.find((item) => item.key === id);
    if (win) win.close();
  }

  async storageSummary() {
    const usage = await fs.usage();
    const all = await idbAll("apps");
    return {
      ...usage,
      appCount: all.length,
      label: formatBytes(usage.total),
    };
  }

  destroy() {
    this.cleanupFns?.forEach((off) => off?.());
    window.removeEventListener("keydown", this.onKey);
    this.wallpaper?.destroy();
    this.taskbar?.destroy();
    this.datePanel?.close();
    this.shortcuts?.close();
    clearInterval(this.clockTimer);
  }
}
