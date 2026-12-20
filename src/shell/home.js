/**
 * The home screen: desktop shortcuts on the left, a widget rail on the right.
 *
 * Shortcuts are app- or file-backed and persisted, so the desktop you arrange
 * is the desktop you come back to. Widgets are live: the clock ticks, storage
 * reads the real filesystem, recent files come from the actual mtimes.
 */
import { h } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { getSettings } from "../core/store.js";
import { APPS, getAppDef } from "../apps/registry.js";
import { appIconEl } from "./taskbar.js";
import { showMenu } from "./menu.js";
import * as fs from "../core/fs.js";

const SHORTCUTS_KEY = "veltrion.desktop.v1";
const MAX_RECENT = 4;

const DEFAULT_SHORTCUTS = [
  { kind: "app", id: "files" },
  { kind: "app", id: "ai" },
  { kind: "app", id: "browser" },
  { kind: "app", id: "terminal" },
  { kind: "app", id: "editor" },
  { kind: "app", id: "paint" },
  { kind: "app", id: "settings" },
];

function readShortcuts() {
  try {
    const saved = JSON.parse(localStorage.getItem(SHORTCUTS_KEY) || "null");
    if (Array.isArray(saved?.items)) return saved;
  } catch {
    /* fall through to the defaults */
  }
  return { items: DEFAULT_SHORTCUTS };
}

function writeShortcuts(store) {
  try {
    localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(store));
  } catch {
    /* storage blocked — shortcuts are a convenience, not data */
  }
}

const clockTime = () =>
  new Date().toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: !getSettings().use24h,
  });

const dateLine = () =>
  new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

export function createHome(desktop) {
  const layer = h("div", { class: "home-layer" });
  const iconGrid = h("div", { class: "home-icons", role: "list" });
  const widgetRail = h("aside", { class: "home-widgets", "aria-label": "Widgets" });

  let store = readShortcuts();

  const fileIcon = (entry) =>
    entry.type === "dir" ? icon("folder") : entry.name.match(/\.(png|jpe?g|gif|webp)$/i) ? icon("image") : icon("file");

  async function openShortcut(item) {
    if (item.kind === "app") {
      await desktop.openApp(item.id);
      return;
    }
    if (item.kind === "path") {
      await desktop.openPath(item.path);
    }
  }

  let dragIndex = null;

  function reorder(from, to) {
    if (from === null || to === null || from === to || to < 0 || to >= store.items.length) return;
    const items = [...store.items];
    const [moved] = items.splice(from, 1);
    items.splice(to, 0, moved);
    store = { ...store, items };
    writeShortcuts(store);
    renderShortcuts();
  }

  function renderShortcuts() {
    iconGrid.replaceChildren(
      ...store.items.map((item, index) => {
        const app = item.kind === "app" ? getAppDef(item.id) : null;
        const label = item.kind === "app" ? app?.name || item.id : item.path?.split("/").filter(Boolean).pop() || item.path;
        const tile = h(
          "button",
          {
            class: "home-icon",
            type: "button",
            role: "listitem",
            title: `${label} — drag to move`,
            draggable: "true",
            onclick: () => openShortcut(item),
            ondragstart: (event) => {
              dragIndex = index;
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", label);
            },
            ondragover: (event) => {
              if (dragIndex === null || dragIndex === index) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
            },
            ondrop: (event) => {
              if (dragIndex === null) return;
              event.preventDefault();
              event.stopPropagation();
              reorder(dragIndex, index);
              dragIndex = null;
            },
            ondragend: () => {
              dragIndex = null;
            },
            oncontextmenu: (event) => {
              event.preventDefault();
              event.stopPropagation();
              showMenu(event.clientX, event.clientY, [
                  { label: "Open", icon: "external", onClick: () => openShortcut(item) },
                  {
                    label: "Remove from desktop",
                    icon: "trash",
                    danger: true,
                    onClick: () => {
                      store = { ...store, items: store.items.filter((entry) => entry !== item) };
                      writeShortcuts(store);
                      renderShortcuts();
                    },
                  },
                ]);
            },
          },
          app
            ? appIconEl(app, "lg")
            : h("span", { class: "app-icon lg home-file-icon" }, fileIcon({ type: item.type || "file", name: label })),
          h("span", { class: "home-icon-label" }, label),
        );
        return tile;
      }),
    );
    iconGrid.hidden = store.items.length === 0;
  }

  /* ------------------------------------------------------------- widgets --- */
  const timeEl = h("div", { class: "widget-time" }, clockTime());
  const dateEl = h("div", { class: "widget-date" }, dateLine());
  const clockCard = h(
    "button",
    {
      class: "widget widget-clock",
      type: "button",
      title: "Open the calendar",
      onclick: () => desktop.datePanel?.toggle?.() ?? desktop.openApp("settings"),
    },
    timeEl,
    dateEl,
  );

  const storageBar = h("div", { class: "widget-bar" });
  const storageText = h("div", { class: "hint" }, "reading the filesystem…");
  const storageCard = h(
    "button",
    {
      class: "widget widget-storage",
      type: "button",
      title: "Open Files",
      onclick: () => desktop.openApp("files"),
    },
    h("div", { class: "widget-head" }, icon("layers"), h("b", {}, "Storage")),
    h("div", { class: "widget-meter" }, storageBar),
    storageText,
  );

  const recentList = h("div", { class: "widget-list" });
  const recentCard = h(
    "div",
    { class: "widget widget-recent" },
    h("div", { class: "widget-head" }, icon("history"), h("b", {}, "Recent files")),
    recentList,
  );

  const systemLine = h("div", { class: "hint" }, "counting…");
  const systemCard = h(
    "div",
    { class: "widget widget-system" },
    h("div", { class: "widget-head" }, icon("cpu"), h("b", {}, "System")),
    systemLine,
    h(
      "div",
      { class: "widget-actions", style: { marginTop: "10px" } },
      h("button", { class: "btn small", type: "button", onclick: () => desktop.openApp("taskmanager") }, icon("cpu"), "Tasks"),
      h("button", { class: "btn small", type: "button", onclick: () => desktop.openApp("settings") }, icon("settings"), "Settings"),
    ),
  );

  widgetRail.append(clockCard, storageCard, recentCard, systemCard);
  layer.append(iconGrid, widgetRail);

  async function refreshStorage() {
    try {
      const usage = await fs.usage();
      const files = await countFiles();
      const total = usage.total || 0;
      storageBar.style.width = `${Math.max(2, Math.min(100, (total / (64 * 1024 * 1024)) * 100))}%`;
      storageText.textContent = `${formatAmount(total)} of 64 MB · ${files} file${files === 1 ? "" : "s"}`;
    } catch {
      storageBar.style.width = "2%";
      storageText.textContent = "filesystem unavailable";
    }
  }

  function formatAmount(bytes) {
    if (!bytes) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    const power = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / 1024 ** power).toFixed(power === 0 ? 0 : 1)} ${units[power]}`;
  }

  async function countFiles() {
    try {
      const all = await fs.usage();
      return all.count || 0;
    } catch {
      return 0;
    }
  }

  async function refreshRecent() {
      const home = `/home/${desktop.account?.username || "user"}`;
    const roots = [home, `${home}/Documents`, `${home}/Pictures`, `${home}/Downloads`, `${home}/Desktop`];
    const seen = new Map();
    for (const root of roots) {
      let entries = [];
      try {
        entries = await fs.list(root);
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (entry.type !== "file") continue;
        if (seen.has(entry.path)) continue;
        seen.set(entry.path, entry);
      }
    }
    const recent = [...seen.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, MAX_RECENT);

    if (!recent.length) {
      recentList.replaceChildren(h("div", { class: "hint" }, "Nothing saved yet — Paint or the editor will fill this in."));
      return;
    }

    recentList.replaceChildren(
      ...recent.map((entry) =>
        h(
          "button",
          {
            class: "widget-file",
            type: "button",
            title: entry.path,
            onclick: () => desktop.openPath(entry.path),
          },
          icon(entry.name.match(/\.(png|jpe?g|gif|webp)$/i) ? "image" : "file"),
          h("span", { class: "widget-file-name" }, entry.name),
          h("span", { class: "hint" }, formatAmount(entry.size || 0)),
        ),
      ),
    );
  }

  function refreshSystem() {
    try {
      const running = (desktop.wm?.list?.() ?? []).length;
      const apps = APPS.length + (desktop.installedApps?.length || 0);
      systemLine.textContent = `${running} window${running === 1 ? "" : "s"} open · ${apps} app${apps === 1 ? "" : "s"} installed`;
    } catch {
      systemLine.textContent = "system stats unavailable";
    }
  }

  function refresh() {
    timeEl.textContent = clockTime();
    dateEl.textContent = dateLine();
    refreshSystem();
  }

  const tick = setInterval(refresh, 15_000);
  /* Files change while the desktop is on screen; a slow poll keeps widgets honest. */
  const poll = setInterval(() => {
    refreshStorage();
    refreshRecent();
  }, 20_000);

  renderShortcuts();
  refresh();
  refreshStorage();
  refreshRecent();
  widgetRail.hidden = getSettings().showWidgets === false;

  return {
    el: layer,
    refresh() {
      refresh();
      refreshStorage();
      refreshRecent();
    },
    refreshSystem,
    /** Put a shortcut for an app on the desktop, once. */
    addApp(id) {
      if (store.items.some((item) => item.kind === "app" && item.id === id)) return false;
      store = { ...store, items: [...store.items, { kind: "app", id }] };
      writeShortcuts(store);
      renderShortcuts();
      return true;
    },
    hide() {
      layer.hidden = true;
    },
    show() {
      layer.hidden = false;
    },
    destroy() {
      clearInterval(tick);
      clearInterval(poll);
      layer.remove();
    },
    layer,
    iconGrid,
    widgetRail,
  };
}
