/**
 * Launcher — the app grid that drops from the top-left corner.
 * Searches apps, installed marketplace apps and files at the same time.
 */
import { h, debounce } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { APPS } from "../apps/registry.js";
import { idbAll } from "../core/store.js";
import { appIconEl } from "./taskbar.js";
import { showMenu } from "./menu.js";

export function createLauncher(desktop) {
  const input = h("input", {
    type: "text",
    placeholder: "Search your apps, files, and more…",
    "aria-label": "Search",
    spellcheck: "false",
    autocomplete: "off",
  });
  const searchIcon = icon("search");
  const search = h(
    "div",
    { class: "launcher-search" },
    searchIcon,
    input,
    h("kbd", {}, "ESC"),
  );

  const scroll = h("div", { class: "launcher-scroll" });
  const footer = h("div", { class: "launcher-footer" });
  const panel = h("div", { class: "launcher rim", role: "dialog", "aria-label": "Launcher" }, search, scroll, footer);
  const backdrop = h("div", { class: "launcher-backdrop" });

  let open = false;
  let focusIndex = 0;
  let flatItems = [];

  function installed() {
    return desktop.installedApps || [];
  }

  function appItems() {
    const list = [
      ...APPS.map((app) => ({ kind: "app", id: app.id, name: app.name, sub: app.category, app })),
      ...installed().map((app) => ({
        kind: "app",
        id: app.id,
        name: app.name,
        sub: "Installed",
        app: { ...app, icon: app.icon || "cube", color: app.color },
      })),
    ];
    return list;
  }

  function renderGrid(items) {
    const grid = h("div", { class: "launcher-grid" });
    flatItems = [];
    items.forEach((item, index) => {
      const node = h(
        "button",
        {
          class: "launcher-item",
          type: "button",
          "data-index": index,
          onclick: () => activate(item),
          oncontextmenu: (event) => {
            if (item.kind !== "app") return;
            event.preventDefault();
            event.stopPropagation();
            showMenu(event.clientX, event.clientY, [
                { label: "Open", icon: "external", onClick: () => activate(item) },
                {
                  label: "Add to desktop",
                  icon: "plus",
                  onClick: () => {
                    const added = desktop.home?.addApp?.(item.id);
                    desktop.toasts?.info?.(
                      added ? "Added to desktop" : "Already on the desktop",
                      added ? `${item.name} now has a shortcut.` : `${item.name} is already there.`,
                    );
                    close();
                  },
                },
              ]);
          },
        },
        appIconEl(item.app, "lg"),
        h("span", { class: "label" }, item.name),
        item.sub ? h("span", { class: "sublabel" }, item.sub) : null,
      );
      grid.append(node);
      flatItems.push({ ...item, node });
    });
    scroll.replaceChildren(
      h("div", { class: "launcher-section" }, h("span", {}, "Applications"), h("span", {}, `${items.length}`)),
      grid,
    );
    paintFocus();
  }

  function renderResults(groups) {
    flatItems = [];
    const frag = document.createDocumentFragment();
    for (const group of groups) {
      if (!group.items.length) continue;
      frag.append(h("div", { class: "launcher-section" }, h("span", {}, group.label)));
      const list = h("div", { class: "launcher-results" });
      for (const item of group.items) {
        const index = flatItems.length;
        const node = h(
          "button",
          { class: "launcher-result", type: "button", "data-index": index, onclick: () => activate(item) },
          item.kind === "file"
            ? h("span", { class: "app-icon", style: { "--app-color": "var(--accent-2)" } }, icon(item.icon || "file"))
            : appIconEl(item.app || { icon: item.icon }, "lg"),
          h(
            "span",
            { class: "meta" },
            h("b", {}, item.name),
            h("span", {}, item.detail || item.sub || ""),
          ),
          h("span", { class: "tag" }, item.kind === "ai" ? "on-device" : item.kind),
        );
        list.append(node);
        flatItems.push({ ...item, node });
      }
      frag.append(list);
    }
    if (!flatItems.length) {
      frag.append(
        h(
          "div",
          { class: "launcher-empty" },
          `Nothing matches “${input.value.trim()}”.`,
          h("br"),
          "Press Enter to ask Veltrion AI, or search the web from the browser.",
        ),
      );
    }
    scroll.replaceChildren(frag);
    focusIndex = 0;
    paintFocus();
  }

  function paintFocus() {
    flatItems.forEach((item, index) => item.node.classList.toggle("is-focused", index === focusIndex));
  }

  /** Ask the on-device model about whatever was typed. */
  function askItem(query) {
    const app = APPS.find((entry) => entry.id === "ai") || { icon: "psychology", color: "#c084fc" };
    return { kind: "ai", name: "Ask Veltrion AI", detail: query, app, prompt: query };
  }

  function activate(item) {
    if (!item) {
      const query = input.value.trim();
      if (query) {
        desktop.openApp("browser", { url: query });
        close();
      }
      return;
    }
    close();
    if (item.kind === "app") desktop.openApp(item.id, item.args);
    else if (item.kind === "file") desktop.openPath(item.path);
    else if (item.kind === "web") desktop.openApp("browser", { url: item.url });
    else if (item.kind === "ai") desktop.openApp("ai", { prompt: item.prompt });
  }

  const searchFiles = debounce(async (query) => {
    if (!query) return;
    try {
      const all = await idbAll("fs");
      const matches = all
        .filter((record) => record.type === "file" && record.name.toLowerCase().includes(query))
        .slice(0, 6)
        .map((record) => ({
          kind: "file",
          name: record.name,
          detail: record.path,
          icon: /\.(png|jpe?g|gif|webp|svg)$/i.test(record.name) ? "image" : "file",
          path: record.path,
        }));
      if (input.value.trim().toLowerCase() !== query) return;
      renderResults([
        { label: "Veltrion AI", items: [askItem(input.value.trim())] },
        { label: "Applications", items: filterApps(query) },
        { label: "Files", items: matches },
      ]);
    } catch {
      /* ignore */
    }
  }, 140);

  function filterApps(query) {
    const q = query.toLowerCase();
    return appItems()
      .filter((item) => item.name.toLowerCase().includes(q) || item.sub.toLowerCase().includes(q))
      .map((item) => ({ ...item, detail: item.sub }));
  }

  input.addEventListener("input", () => {
    const query = input.value.trim().toLowerCase();
    if (!query) {
      renderGrid(appItems());
      return;
    }
    const apps = filterApps(query);
    renderResults([
      { label: "Veltrion AI", items: [askItem(input.value.trim())] },
      { label: "Applications", items: apps },
    ]);
    searchFiles(query);
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusIndex = Math.min(flatItems.length - 1, focusIndex + 4);
      paintFocus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusIndex = Math.max(0, focusIndex - 4);
      paintFocus();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focusIndex = Math.min(flatItems.length - 1, focusIndex + 1);
      paintFocus();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusIndex = Math.max(0, focusIndex - 1);
      paintFocus();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (flatItems[focusIndex]) activate(flatItems[focusIndex]);
      else activate(null);
    }
  });

  function renderFooter() {
    const account = desktop.account;
    footer.replaceChildren(
      h(
        "button",
        {
          class: "launcher-user",
          type: "button",
          onclick: (event) => {
            close();
            desktop.showAccountMenu(event);
          },
        },
        h(
          "span",
          {
            class: "shelf-avatar",
            style: {
              width: "26px",
              height: "26px",
              fontSize: "10.5px",
              "--avatar-hue": String(account?.avatar?.hue ?? 280),
            },
          },
          account?.avatar?.glyph || "V",
        ),
        h("span", { class: "name" }, account?.displayName || account?.username || "Guest"),
      ),
      h(
        "button",
        { class: "icon-btn", type: "button", title: "Keyboard shortcuts (Ctrl+/)", onclick: () => { close(); desktop.shortcuts.open(); } },
        icon("terminal"),
      ),
      h(
        "button",
        { class: "icon-btn", type: "button", title: "Settings", onclick: () => { close(); desktop.openApp("settings"); } },
        icon("settings"),
      ),
      h(
        "button",
        { class: "icon-btn", type: "button", title: "Power", onclick: () => { close(); desktop.showPowerMenu(); } },
        icon("power"),
      ),
    );
  }

  function openLauncher() {
    if (open) return;
    open = true;
    desktop.closeQuickPanel?.();
    renderFooter();
    renderGrid(appItems());
    input.value = "";
    document.body.append(backdrop, panel);
    requestAnimationFrame(() => input.focus());
  }

  function close() {
    if (!open) return;
    open = false;
    panel.classList.add("closing");
    const done = () => {
      panel.remove();
      backdrop.remove();
      panel.classList.remove("closing");
    };
    setTimeout(done, 150);
  }

  backdrop.addEventListener("pointerdown", close);

  // keep the grid fresh when an app is installed elsewhere
  desktop.onAppsChanged = () => {
    if (open) renderGrid(appItems());
  };

  return {
    open: openLauncher,
    close,
    toggle: () => (open ? close() : openLauncher()),
    isOpen: () => open,
  };
}
