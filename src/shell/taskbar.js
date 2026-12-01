/**
 * The shelf: launcher, pinned apps, running indicators and the status area.
 *
 * Layout follows a real desktop shelf rather than a floating dock: a full-width
 * bar with a circular launcher on the left, centred app tiles with a running
 * marker underneath, and a status cluster on the right (network, volume, clock,
 * profile) that opens quick settings.
 */
import { h, svg } from "../core/dom.js";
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

/** The nine-dot launcher mark used by ChromeOS-style shelves. */
function launcherMark() {
  let dots = "";
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      dots += `<circle cx="${5 + col * 7}" cy="${5 + row * 7}" r="2" fill="currentColor" stroke="none"/>`;
    }
  }
  return svg("0 0 24 24", `<g>${dots}</g>`, { class: "launcher-dots", fill: "currentColor", stroke: "none" });
}

/** Battery-shaped indicator with a fill level. */
function batteryIcon(level = 0.8) {
  const width = Math.max(1.4, Math.min(15, Math.round(level * 15)));
  return svg(
    "0 0 26 14",
    `<rect x="0.9" y="1.4" width="20.4" height="11.2" rx="3" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".7"/>
     <rect x="3.2" y="3.7" width="${width}" height="6.6" rx="1.6" fill="currentColor" stroke="none"/>
     <rect x="22.4" y="5" width="2.2" height="4" rx="1.1" fill="currentColor" stroke="none" opacity=".55"/>`,
    { class: "status-battery" },
  );
}

export function createTaskbar(desktop) {
  const appsRow = h("div", { class: "shelf-apps" });

  const launcherBtn = h(
    "button",
    {
      class: "shelf-launcher",
      type: "button",
      "aria-label": "Launcher",
      "data-label": "Apps",
      onclick: () => desktop.toggleLauncher(),
    },
    launcherMark(),
  );

  const wifiBtn = h("span", { class: "status-item", role: "img", "aria-label": "Network", title: "Network" }, icon("wifi"));
  const volumeBtn = h("span", { class: "status-item", role: "img", "aria-label": "Volume", title: "Volume" }, icon("volume"));
  const batteryButton = h(
    "span",
    { class: "status-item status-battery-btn", role: "img", "aria-label": "Battery", title: "Battery", hidden: true },
    batteryIcon(0.82),
  );

  const clockDate = h("span", { class: "date" });
  const clockTime = h("span", { class: "time" });

  /* Tray icons open quick settings; the clock opens the calendar. Two targets,
     like a real shelf. */
  const statusButton = h(
    "button",
    {
      class: "shelf-status-button",
      type: "button",
      "aria-label": "Quick settings",
      title: "Quick settings",
      onclick: () => desktop.showQuickPanel(),
    },
    h("span", { class: "status-icons" }, wifiBtn, volumeBtn, batteryButton),
  );

  const clockButton = h(
    "button",
    {
      class: "shelf-clock status-clock",
      type: "button",
      "aria-label": "Calendar and notifications",
      onclick: () => desktop.showDatePanel(),
    },
    clockTime,
    clockDate,
  );

  const deskLabel = h("span", { class: "shelf-desk-label" }, "1");
  const deskButton = h(
    "button",
    {
      class: "shelf-desks",
      type: "button",
      "aria-label": "Desks",
      title: "Desks — Ctrl+Alt+←/→",
      onclick: (event) => desktop.showDeskMenu(event),
    },
    icon("layers"),
    deskLabel,
  );

  const avatarBtn = h("button", { class: "shelf-avatar", type: "button", title: "Account", "aria-label": "Account menu" });

  const el = h(
    "div",
    { class: "taskbar shelf" },
    h("div", { class: "shelf-start" }, launcherBtn, deskButton),
    appsRow,
    h("div", { class: "shelf-status" }, statusButton, clockButton, avatarBtn),
  );

  function paintAvatar() {
    const account = desktop.account;
    const hue = account?.avatar?.hue ?? 280;
    avatarBtn.textContent = account?.avatar?.glyph || "V";
    avatarBtn.style.setProperty("--avatar-hue", String(hue));
    avatarBtn.title = account?.displayName || "Account";
    avatarBtn.onclick = (event) => desktop.showAccountMenu(event);
  }

  function paintDesks() {
    const info = desktop.wm?.deskInfo?.() || { count: 1, active: 0 };
    deskLabel.textContent = String(info.active + 1);
    deskButton.classList.toggle("has-many", info.count > 1);
    deskButton.title = `Desk ${info.active + 1} of ${info.count} · Ctrl+Alt+←/→`;
  }

  function paintStatus() {
    const online = navigator.onLine !== false;
    wifiBtn.replaceChildren(icon(online ? "wifi" : "wifi"));
    wifiBtn.classList.toggle("is-off", !online);
    wifiBtn.title = online ? "Network: connected" : "Network: offline";

    const muted = (desktop.volume ?? 0.4) <= 0.001;
    volumeBtn.replaceChildren(icon(muted ? "mute" : "volume"));
    volumeBtn.classList.toggle("is-off", muted);
    volumeBtn.title = muted ? "Volume: muted" : `Volume: ${Math.round((desktop.volume ?? 0.4) * 100)}%`;

    /* The Battery API is gone from desktop browsers; only show a level when the
       platform actually reports one. */
    if (navigator.getBattery) {
      navigator
        .getBattery()
        .then((battery) => {
          batteryButton.replaceChildren(batteryIcon(battery.level), h("span", { class: "status-battery-level" }, `${Math.round(battery.level * 100)}%`));
          batteryButton.title = `Battery: ${Math.round(battery.level * 100)}%`;
          batteryButton.hidden = false;
        })
        .catch(() => {
          batteryButton.hidden = true;
        });
    } else {
      batteryButton.hidden = true;
    }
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
    appsRow.classList.toggle("is-empty", buttons.length === 0);
  }

  function taskbarButton(app, wins = [], key = app.key || app.id) {
    const active = wins.some((win) => win.active);
    const minimized = wins.length > 0 && wins.every((win) => win.minimized);
    const label = app.title || app.name;
    const button = h(
      "button",
      {
        class: ["shelf-app", wins.length && "is-running", active && "is-active", minimized && "is-minimized"]
          .filter(Boolean)
          .join(" "),
        type: "button",
        "data-label": label,
        title: label,
        "aria-label": label,
        onclick: () => desktop.launchFromTaskbar(key),
      },
      appIconEl(app),
    );
    if (wins.length > 1) button.dataset.count = String(wins.length);
    return button;
  }

  function tick() {
    const settings = getSettings();
    const now = new Date();
    clockTime.textContent = now.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
      ...(settings.showSeconds && window.innerWidth > 560 ? { second: "2-digit" } : {}),
      hour12: !settings.use24h,
    });
    clockDate.textContent = now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    statusButton.title = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  }

  tick();
  const timer = setInterval(tick, 1000);
  paintAvatar();
  paintStatus();
  paintDesks();
  renderButtons();

  const offWindows = on("windows", () => renderButtons());
  const offAccount = on("account", () => paintAvatar());
  const offSettings = on("settings", () => paintStatus());
  const offDesks = on("desks", () => paintDesks());
  const onNetwork = () => paintStatus();
  window.addEventListener("online", onNetwork);
  window.addEventListener("offline", onNetwork);

  return {
    el,
    renderButtons,
    paintStatus,
    paintDesks,
    destroy() {
      clearInterval(timer);
      offWindows();
      offAccount();
      offSettings();
      offDesks();
      window.removeEventListener("online", onNetwork);
      window.removeEventListener("offline", onNetwork);
      el.remove();
    },
  };
}
