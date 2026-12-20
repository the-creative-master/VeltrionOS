/**
 * Veltrion OS — entry point.
 *
 *   boot animation → (first run? setup : lock screen) → desktop
 */
import "./styles/base.css";
import "./styles/boot.css";
import "./styles/shell.css";
import "./styles/windows.css";
import "./styles/apps.css";
import "./styles/games.css";
import "./styles/ai.css";
import "./styles/home.css";
import "./styles/setup.css";
import "./styles/responsive.css";

import { h } from "./core/dom.js";
import { getAccount, getSettings, saveSettings, writeBeacon, emit } from "./core/store.js";
import { applyTheme } from "./theme/themes.js";
import { playBoot } from "./boot/boot.js";
import { runSetup } from "./setup/setup.js";
import { createLockScreen } from "./shell/lock.js";
import { Desktop } from "./shell/desktop.js";
import { BASE, appRoute } from "./core/public-url.js";

const host = document.getElementById("app");

/* Paint the accent before the first frame so the boot card is already tinted. */
applyTheme(getSettings());

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return null;
  /* A worker from an earlier visit still runs until it is replaced, so check for
     a new sw.js on every boot and reload once when it takes over — otherwise a
     proxy fix can sit unseen behind a cached worker. */
  const hadController = Boolean(navigator.serviceWorker.controller);
  try {
    const registration = await navigator.serviceWorker.register(appRoute("sw.js"), { scope: BASE, updateViaCache: "none" });
    await navigator.serviceWorker.ready;
    registration.update().catch(() => {});
    if (hadController) {
      let reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (reloaded) return;
        reloaded = true;
        location.reload();
      });
    }
    return registration;
  } catch (error) {
    console.warn("Veltrion: service worker unavailable — proxy and app files disabled.", error);
    return null;
  }
}

async function startDesktop(account, { lock = false } = {}) {
  const desktop = new Desktop(host, { account });
  await desktop.mount();
  window.veltrion = desktop;

  if (lock && account?.verifier) {
    const screen = createLockScreen(desktop, {
      mode: "boot",
      onUnlock: () => {
        desktop.lockScreen = null;
      },
    });
    desktop.lockScreen = screen;
    desktop.root.append(screen.el);
  }
  return desktop;
}

async function main() {
  const params = new URLSearchParams(location.search);
  const skipBoot = params.has("fast") || params.has("noboot");
  const settings = getSettings();

  if (!skipBoot) {
    const pose = params.has("pose") ? Number(params.get("pose")) : null;
    await playBoot(host, { quick: params.has("fast"), pose });
    if (pose !== null) return; // debug view: hold the boot card
  }

  registerServiceWorker();

  let account = getAccount();
  const firstRun = !account || !settings.firstRunDone;

  if (firstRun) {
    await new Promise((resolve) => {
      runSetup(host, {
        onDone: async ({ mode } = {}) => {
          account = getAccount();
          saveSettings({ firstRunDone: true, bootSeen: true });
          emit("setup-done", { mode });
          resolve();
        },
      });
    });
    if (account) await writeBeacon(account);
    await startDesktop(getAccount());
    return;
  }

  await startDesktop(account, { lock: settings.lockOnBoot !== false });
}

main().catch((error) => {
  console.error("Veltrion failed to start", error);
  host.append(
    h(
      "div",
      {
        style: {
          position: "fixed",
          inset: "0",
          display: "grid",
          placeItems: "center",
          gap: "12px",
          padding: "30px",
          textAlign: "center",
          background: "#05060f",
          color: "#eef0ff",
          fontFamily: "system-ui, sans-serif",
        },
      },
      h("div", { style: { fontSize: "22px", fontWeight: "700" } }, "Veltrion could not start"),
      h("pre", { style: { fontSize: "12px", color: "#a2a8c6", whiteSpace: "pre-wrap" } }, String(error?.stack || error)),
      h(
        "button",
        {
          style: {
            marginTop: "10px",
            padding: "10px 18px",
            borderRadius: "999px",
            border: "1px solid #33384f",
            background: "rgba(255,255,255,.06)",
            color: "#fff",
          },
          onclick: () => location.reload(),
        },
        "Reload",
      ),
    ),
  );
});
