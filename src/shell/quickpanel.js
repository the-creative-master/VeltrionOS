/**
 * Quick settings: brightness, volume, motion, accent swatches, power.
 */
import { h } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { getSettings, saveSettings } from "../core/store.js";
import { THEMES } from "../theme/themes.js";
import { showMenu } from "./menu.js";

export function createQuickPanel(desktop) {
  let panel = null;

  function toggle() {
    if (panel) close();
    else open();
  }

  function open() {
    close();
    const settings = getSettings();

    const slider = (label, iconName, value, onInput) => {
      const range = h("input", {
        type: "range",
        min: "10",
        max: "100",
        value: String(value),
        style: { "--fill": `${value}%` },
        oninput: (event) => {
          const next = Number(event.target.value);
          range.style.setProperty("--fill", `${next}%`);
          onInput(next);
        },
      });
      return h("div", { class: "qp-slider", title: label }, icon(iconName), range);
    };

    const toggleBtn = (label, iconName, on, onClick) =>
      h(
        "button",
        {
          class: `qp-toggle${on ? " on" : ""}`,
          type: "button",
          "aria-pressed": String(on),
          onclick: (event) => {
            event.currentTarget.classList.toggle("on");
            onClick(event.currentTarget.classList.contains("on"));
          },
        },
        icon(iconName),
        h("span", {}, label),
      );

    const themeRow = h(
      "div",
      { class: "qp-themes" },
      THEMES.map((theme) =>
        h("button", {
          class: `qp-theme${settings.theme === theme.id ? " active" : ""}`,
          type: "button",
          title: theme.name,
          style: { background: `linear-gradient(135deg, ${theme.accent}, ${theme.accent2})` },
          onclick: (event) => {
            saveSettings({ theme: theme.id });
            desktop.applySettings();
            [...event.currentTarget.parentElement.children].forEach((el) => el.classList.remove("active"));
            event.currentTarget.classList.add("active");
          },
        }),
      ),
    );

    panel = h(
      "div",
      { class: "quickpanel rim", role: "dialog", "aria-label": "Quick settings" },
      h(
        "div",
        { class: "row between" },
        h(
          "div",
          {},
          h("div", { style: { fontSize: "13px", fontWeight: 650 } }, desktop.account?.displayName || "Veltrion"),
          h(
            "div",
            { class: "hint" },
            `${desktop.wispState?.connected ? "Proxy online" : "Proxy idle"} · ${navigator.onLine ? "Network up" : "Offline"}`,
          ),
        ),
        h("button", { class: "icon-btn", type: "button", "aria-label": "Close", onclick: close }, icon("close")),
      ),
      slider("Brightness", "brightness", desktop.brightness, (value) => desktop.setBrightness(value)),
      slider("Volume", "volume", Math.round((desktop.volume ?? 0.4) * 100), (value) => desktop.setVolume(value / 100)),
      themeRow,
      h(
        "div",
        { class: "row", style: { gap: "8px" } },
        toggleBtn("Wallpaper motion", "play", settings.wallpaperMotion, (on) => {
          saveSettings({ wallpaperMotion: on });
          desktop.applySettings();
        }),
        toggleBtn("Calm mode", "pause", settings.reduceMotion, (on) => {
          saveSettings({ reduceMotion: on });
          desktop.applySettings();
        }),
      ),
      h(
        "div",
        { class: "qp-power" },
        h("button", { class: "btn small", type: "button", onclick: () => { close(); desktop.lock(); } }, icon("lock"), "Lock"),
        h(
          "button",
          { class: "btn small", type: "button", onclick: () => { close(); desktop.openApp("settings"); } },
          icon("settings"),
          "Settings",
        ),
        h("button", { class: "btn small danger", type: "button", onclick: () => { close(); desktop.showPowerMenu(); } }, icon("power"), "Power"),
      ),
    );

    document.body.append(panel);
    setTimeout(() => {
      const dismiss = (event) => {
        if (panel?.contains(event.target)) return;
        close();
        window.removeEventListener("pointerdown", dismiss, true);
      };
      window.addEventListener("pointerdown", dismiss, true);
    }, 0);
  }

  function close() {
    panel?.remove();
    panel = null;
  }

  return { toggle, open, close, isOpen: () => Boolean(panel) };
}

export function showPowerMenu(desktop, x, y) {
  showMenu(
    x ?? window.innerWidth - 220,
    y ?? window.innerHeight - 200,
    [
      { label: "Lock", icon: "lock", onClick: () => desktop.lock() },
      { label: "Restart", icon: "refresh", onClick: () => desktop.restart() },
      { label: "Shut down", icon: "power", danger: true, onClick: () => desktop.shutdown() },
      { separator: true },
      { label: "Settings", icon: "settings", onClick: () => desktop.openApp("settings") },
    ],
    document.body,
  );
}

export function showAccountMenu(desktop, event) {
  const rect = event?.currentTarget?.getBoundingClientRect();
  const x = rect ? rect.left - 150 : window.innerWidth - 210;
  const y = rect ? rect.top - 212 : window.innerHeight - 240;
  const account = desktop.account;
  showMenu(
    x,
    y,
    [
      { label: account?.displayName || "Guest", icon: "user", onClick: () => desktop.openApp("settings", { section: "account" }) },
      { label: "Account & security", icon: "shield", onClick: () => desktop.openApp("settings", { section: "account" }) },
      { label: "Appearance", icon: "palette", onClick: () => desktop.openApp("settings", { section: "appearance" }) },
      { separator: true },
      { label: "Lock desktop", icon: "lock", onClick: () => desktop.lock() },
      { label: "Sign out", icon: "power", onClick: () => desktop.signOut() },
    ],
    document.body,
  );
}
