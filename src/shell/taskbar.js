/**
 * The shelf: home button, running apps, clock, tray and quick settings.
 */
import { h } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { getSettings, on } from "../core/store.js";
import { pinnedApps } from "../apps/registry.js";

export function appIconEl(app, size = "md") {
  const el = h(
    "span",
    { class: `app-icon${size === "lg" ? " lg" : ""}`, style: { "--app-color": app.color || "var(--accent)" } },
    app.glyph ? h("span", { class: "glyph" }, app.glyph) : icon(app.icon || "cube"),
  );
  return el;
}

export function createTaskbar(desktop) {
  const appsRow = h("div", { class: "taskbar-apps" });
  const homeBtn = h(
    "button",
    {
      class: "taskbar-home",
      type: "button",
      title: "Launcher  (Super)",
      "aria-label": "Open launcher",
      onclick: () => desktop.toggleLauncher(),
    },
    icon("grid"),
  );

  const clockDate = h("span", { class: "date" });
  const clockTime = h("span", { class: "time" });
  const clock = h("button", { class: "tray-clock", type: "button", onclick: () => desktop.showQuickPanel() }, clockDate, clockTime);

  const quickBtn = h(
    "button",
    { class: "icon-btn tray-quick", type: "button", title: "Quick settings", "aria-label": "Quick settings", onclick: () => desktop.showQuickPanel() },
    icon("layers"),
  );

  const avatarBtn = h("button", { class: "tray-avatar", type: "button", title: "Account", "aria-label": "Account menu" });

  const tray = h("div", { class: "taskbar-right" }, quickBtn, clock, avatarBtn);
  const el = h("div", { class: "taskbar" }, homeBtn, appsRow, tray);

  function paintAvatar() {
    const account = desktop.account;
    const hue = account?.avatar?.hue ?? 280;
    avatarBtn.textContent = account?.avatar?.glyph || "V";
    avatarBtn.style.background = `linear-gradient(150deg, hsl(${hue} 85% 65%), hsl(${(hue + 55) % 360} 85% 58%))`;
    avatarBtn.onclick = (event) => desktop.showAccountMenu(event);
  }

  function renderButtons(snapshot = desktop.wm.snapshot()) {
    const pinned = pinnedApps();
    const runningByKey = new Map();
    for (const win of snapshot) {
      if (!runningByKey.has(win.key)) runningByKey.set(win.key, []);
      runningByKey.get(win.key).push(win);
    }

    const buttons = [];
    for (const app of pinned) {
      const running = runningByKey.get(app.id) || [];
      runningByKey.delete(app.id);
      buttons.push(taskbarButton(app, running));
    }
    for (const [key, wins] of runningByKey) {
      buttons.push(taskbarButton(wins[0], wins, key));
    }
    appsRow.replaceChildren(...buttons);
  }

  function taskbarButton(app, wins = [], key = app.key || app.id) {
    const active = wins.some((win) => win.active);
    const minimized = wins.length > 0 && wins.every((win) => win.minimized);
    const button = h(
      "button",
      {
        class: ["taskbar-app", active && "is-active", minimized && "is-minimized"].filter(Boolean).join(" "),
        type: "button",
        title: app.title || app.name,
        "aria-label": app.title || app.name,
        onclick: () => desktop.launchFromTaskbar(key),
      },
      appIconEl(app),
    );
    if (wins.length > 1) {
      button.style.setProperty("--count", String(wins.length));
    }
    return button;
  }

  function tick() {
    const settings = getSettings();
    const now = new Date();
    const time = now.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
      ...(settings.showSeconds && window.innerWidth > 560 ? { second: "2-digit" } : {}),
      hour12: !settings.use24h,
    });
    clockTime.textContent = time;
    clockDate.textContent = now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  }

  tick();
  const timer = setInterval(tick, 1000);
  paintAvatar();
  renderButtons();

  const offWindows = on("windows", () => renderButtons());
  const offAccount = on("account", () => paintAvatar());

  return {
    el,
    renderButtons,
    destroy() {
      clearInterval(timer);
      offWindows();
      offAccount();
      el.remove();
    },
  };
}
