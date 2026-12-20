/**
 * Settings — appearance, account, browser, storage, about.
 */
import { h, clear, formatBytes } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { getSettings, saveSettings, getAccount, saveAccount, idbAll, idbPut, idbClear, resetSettings, writeBeacon, WINDOW_SESSION_KEY } from "../core/store.js";
import { changePassword, regenerateRecoveryKey, verifyPassword, AVATAR_GLYPHS } from "../core/accounts.js";
import { THEMES, WALLPAPERS, previewWallpaper } from "../theme/themes.js";
import * as fs from "../core/fs.js";
import { WISP_PRESETS, probeWisp, TRANSPORTS } from "./browser.js";
import { clearAll as clearCookies } from "../core/cookies.js";
import { VERSION, SHORTCUTS } from "./about-data.js";
import { AI_MODELS, PERSONAS, VISION_MODELS, modelById, sizeLabel, visionModelById } from "../core/ai/models.js";
import { readAiPrefs, writeAiPrefs, weightCacheReport, clearWeights } from "../core/ai/store.js";

const SECTIONS = [
  { id: "appearance", label: "Appearance", icon: "palette" },
  { id: "account", label: "Account & security", icon: "shield" },
  { id: "ai", label: "Veltrion AI", icon: "psychology" },
  { id: "browser", label: "Browser & network", icon: "globe" },
  { id: "storage", label: "Apps & storage", icon: "layers" },
  { id: "system", label: "System", icon: "cpu" },
];

export function mount({ body, desktop, args }) {
  let section = args?.section || "appearance";
  const nav = h("div", { class: "settings-nav" });
  const pane = h("div", { class: "settings-body" });
  body.append(h("div", { class: "settings" }, nav, pane));

  function renderNav() {
    nav.replaceChildren(
      h("div", { class: "sidebar-label" }, "Settings"),
      ...SECTIONS.map((item) =>
        h(
          "button",
          {
            class: `sidebar-item${section === item.id ? " active" : ""}`,
            type: "button",
            onclick: () => {
              section = item.id;
              renderNav();
              render();
            },
          },
          icon(item.icon),
          item.label,
        ),
      ),
    );
  }

  function toggleRow(title, description, value, onChange) {
    const toggle = h(
      "button",
      {
        class: `toggle${value ? " on" : ""}`,
        type: "button",
        role: "switch",
        "aria-checked": String(value),
        onclick: (event) => {
          const next = !event.currentTarget.classList.contains("on");
          event.currentTarget.classList.toggle("on", next);
          event.currentTarget.setAttribute("aria-checked", String(next));
          onChange(next);
        },
      },
    );
    return h(
      "div",
      { class: "setting-row" },
      h("div", { class: "grow" }, h("div", { class: "label" }, title), h("div", { class: "desc" }, description)),
      toggle,
    );
  }

  /* -------------------------------------------------------- appearance --- */
  function renderAppearance() {
    const settings = getSettings();
    const themeGrid = h(
      "div",
      { class: "theme-grid" },
      ...THEMES.map((theme) =>
        h(
          "button",
          {
            class: `theme-card${settings.theme === theme.id ? " active" : ""}`,
            type: "button",
            onclick: () => {
              saveSettings({ theme: theme.id });
              render();
            },
          },
          h("div", { class: "theme-swatch", style: { background: `linear-gradient(135deg, ${theme.accent}, ${theme.accent2})` } }),
          h("div", { class: "name" }, theme.name),
        ),
      ),
    );

    const wallGrid = h("div", { class: "wallpaper-grid" });
    for (const wallpaper of WALLPAPERS) {
      const canvas = h("canvas");
      const card = h(
        "button",
        {
          class: `wallpaper-card${settings.wallpaper === wallpaper.id ? " active" : ""}`,
          type: "button",
          onclick: () => {
            saveSettings({ wallpaper: wallpaper.id });
            render();
          },
        },
        canvas,
        h("span", { class: "cap" }, wallpaper.name),
      );
      wallGrid.append(card);
      requestAnimationFrame(() => previewWallpaper(canvas, wallpaper.id, settings.theme));
    }

    return h(
      "div",
      {},
      h("h2", {}, "Appearance"),
      h("p", { class: "section-sub" }, "Six accents, six procedural wallpapers. Everything re-tints live."),
      h("div", { class: "card" }, h("div", { class: "card-head" }, h("h4", {}, "Accent")), themeGrid),
      h("div", { class: "card" }, h("div", { class: "card-head" }, h("h4", {}, "Wallpaper")), wallGrid),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("h4", {}, "Motion & sound")),
        toggleRow("Animated wallpaper", "The wallpaper renders at 30 fps on a canvas.", settings.wallpaperMotion, (value) =>
          saveSettings({ wallpaperMotion: value }),
        ),
        toggleRow("Calm mode", "Reduces every animation in the OS to near-zero.", settings.reduceMotion, (value) =>
          saveSettings({ reduceMotion: value }),
        ),
        toggleRow("Glass transparency", "Blurred panels behind windows and menus.", settings.transparency, (value) =>
          saveSettings({ transparency: value }),
        ),
        toggleRow("Interface sounds", "Soft synthesised clicks and chimes.", settings.sounds, (value) =>
          saveSettings({ sounds: value }),
        ),
      ),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("h4", {}, "Clock")),
        toggleRow("24-hour time", "Switch the shelf clock and lock screen.", settings.use24h, (value) => saveSettings({ use24h: value })),
        toggleRow("Show seconds", "Adds seconds to the shelf clock.", settings.showSeconds, (value) => saveSettings({ showSeconds: value })),
      ),
      h(
        "div",
        { class: "card" },
        h(
          "div",
          { class: "card-head" },
          h("div", {}, h("h4", {}, "Session"), h("p", {}, "What comes back when the desktop loads again.")),
        ),
        toggleRow(
          "Restore windows on startup",
          "Reopens the windows you had open, in the same place and size, minimised ones still minimised.",
          settings.restoreSession !== false,
          (value) => saveSettings({ restoreSession: value }),
        ),
        h(
          "button",
          {
            class: "btn small",
            type: "button",
            style: { marginTop: "10px" },
            onclick: () => {
              localStorage.removeItem(WINDOW_SESSION_KEY);
              status.textContent = "Saved window session forgotten.";
            },
          },
          icon("trash"),
          "Forget this session",
        ),
      ),
    );
  }

  /* ----------------------------------------------------------- account --- */
  function renderAccount() {
    const account = getAccount() || {};
    const avatar = account.avatar || { glyph: "V", hue: 280 };
    const hue = (value) => `hsl(${value} 85% 62%)`;

    const preview = h("div", {
      class: "avatar-preview",
      style: { background: `linear-gradient(150deg, ${hue(avatar.hue)}, ${hue((avatar.hue + 60) % 360)})` },
    }, avatar.glyph);

    const glyphRow = h(
      "div",
      { class: "glyph-picker" },
      ...AVATAR_GLYPHS.map((glyph) =>
        h(
          "button",
          {
            class: `glyph-choice${avatar.glyph === glyph ? " active" : ""}`,
            type: "button",
            onclick: () => {
              const next = { ...account, avatar: { ...avatar, glyph } };
              saveAccount(next);
              writeBeacon(next);
              desktop.account = next;
              render();
            },
          },
          glyph,
        ),
      ),
    );

    const hueMarker = h("i", { style: { left: `${(avatar.hue / 360) * 100}%` } });
    const hueTrack = h("div", { class: "hue-track" }, hueMarker);
    hueTrack.addEventListener("pointerdown", (event) => {
      const rect = hueTrack.getBoundingClientRect();
      const move = (moveEvent) => {
        const ratio = Math.min(1, Math.max(0, (moveEvent.clientX - rect.left) / rect.width));
        hueMarker.style.left = `${ratio * 100}%`;
        preview.style.background = `linear-gradient(150deg, ${hue(Math.round(ratio * 359))}, ${hue((Math.round(ratio * 359) + 60) % 360)})`;
      };
      const up = () => {
        const value = Math.round((parseFloat(hueMarker.style.left) / 100) * 359);
        const next = { ...account, avatar: { ...avatar, hue: value } };
        saveAccount(next);
        writeBeacon(next);
        desktop.account = next;
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        render();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      move(event);
    });

    const nameInput = h("input", { class: "input", value: account.displayName || account.username || "" });
    const saveName = h(
      "button",
      {
        class: "btn small",
        type: "button",
        onclick: () => {
          const next = { ...account, displayName: nameInput.value.trim() || account.username };
          saveAccount(next);
          writeBeacon(next);
          desktop.account = next;
          desktop.toasts.success("Profile updated", next.displayName);
        },
      },
      "Save",
    );

    const currentPass = h("input", { class: "input", type: "password", placeholder: "Current password" });
    const nextPass = h("input", { class: "input", type: "password", placeholder: "New password" });
    const confirmPass = h("input", { class: "input", type: "password", placeholder: "Repeat new password" });
    const passError = h("div", { class: "error-text" });
    const passBtn = h(
      "button",
      { class: "btn small", type: "button" },
      "Update password",
    );
    passBtn.addEventListener("click", async () => {
      passError.textContent = "";
      if (nextPass.value !== confirmPass.value) {
        passError.textContent = "New passwords do not match";
        return;
      }
      if (nextPass.value.length < 6) {
        passError.textContent = "Use at least 6 characters";
        return;
      }
      passBtn.disabled = true;
      try {
        await changePassword(currentPass.value, nextPass.value);
        desktop.toasts.success("Password updated", "Use the new password next time you unlock.");
        currentPass.value = nextPass.value = confirmPass.value = "";
      } catch (error) {
        passError.textContent = error.message;
      } finally {
        passBtn.disabled = false;
      }
    });

    const recoveryInput = h("input", { class: "input", type: "password", placeholder: "Password" });
    const recoveryOut = h("div", { class: "hint" });
    const recoveryBtn = h("button", { class: "btn small", type: "button" }, icon("key"), "New recovery key");
    recoveryBtn.addEventListener("click", async () => {
      recoveryBtn.disabled = true;
      try {
        const key = await regenerateRecoveryKey(recoveryInput.value);
        recoveryOut.replaceChildren(
          h("div", { class: "hint" }, "Your new key — store it now, it will not be shown again:"),
          h("code", { class: "mono", style: { display: "block", marginTop: "8px", fontSize: "14px", color: "var(--text)" } }, key),
          h(
            "button",
            {
              class: "btn small",
              type: "button",
              style: { marginTop: "8px" },
              onclick: async () => {
                await navigator.clipboard.writeText(key);
                desktop.toasts.success("Copied", "Recovery key on the clipboard");
              },
            },
            icon("copy"),
            "Copy",
          ),
        );
        recoveryInput.value = "";
      } catch (error) {
        recoveryOut.textContent = error.message;
      } finally {
        recoveryBtn.disabled = false;
      }
    });

    const resetInput = h("input", { class: "input", placeholder: 'Type DELETE to confirm' });
    const resetBtn = h(
      "button",
      { class: "btn small danger", type: "button" },
      icon("trash"),
      "Erase this Veltrion",
    );
    resetBtn.addEventListener("click", async () => {
      if (resetInput.value.trim().toUpperCase() !== "DELETE") {
        desktop.toasts.warn("Not confirmed", "Type DELETE exactly.");
        return;
      }
      await idbClear("fs");
      await idbClear("apps");
      localStorage.clear();
      sessionStorage.clear();
      await writeBeacon(null);
      location.reload();
    });

    return h(
      "div",
      {},
      h("h2", {}, "Account & security"),
      h("p", { class: "section-sub" }, "Your password never leaves this device: only a PBKDF2 verifier is stored."),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("h4", {}, "Profile")),
        h(
          "div",
          { class: "row", style: { gap: "18px", alignItems: "flex-start" } },
          preview,
          h(
            "div",
            { class: "stack grow" },
            glyphRow,
            h("div", { class: "field" }, h("label", {}, "Display name"), h("div", { class: "row" }, h("div", { class: "grow" }, nameInput), saveName)),
            h("div", { class: "hint" }, `Username: ${account.username || "—"} · member since ${account.createdAt ? new Date(account.createdAt).toLocaleDateString() : "today"}`),
          ),
        ),
        h("div", { style: { marginTop: "16px" } }, hueTrack),
        h("div", { class: "hint", style: { marginTop: "6px" } }, "Drag to change your avatar colour."),
      ),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("h4", {}, "Password")),
        h(
          "div",
          { class: "stack" },
          currentPass,
          h("div", { class: "row", style: { gap: "8px" } }, nextPass, confirmPass),
          passError,
          h("div", { class: "row" }, passBtn),
        ),
      ),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("h4", {}, "Lock behaviour")),
        toggleRow(
          "Ask for the password at boot",
          "Turn off for a kiosk-style desktop that opens straight to work.",
          account.lockOnBoot !== false,
          (value) => {
            const next = { ...account, lockOnBoot: value };
            saveAccount(next);
            saveSettings({ lockOnBoot: value });
          },
        ),
        h(
          "div",
          { class: "setting-row" },
          h("div", { class: "grow" }, h("div", { class: "label" }, "Lock now"), h("div", { class: "desc" }, "Blurs the desktop and asks for your password.")),
          h("button", { class: "btn small", type: "button", onclick: () => desktop.lock() }, icon("lock"), "Lock"),
        ),
      ),
      h(
        "div",
        { class: "card" },
        h(
          "div",
          { class: "card-head" },
          h("div", {}, h("h4", {}, "Recovery key"), h("p", {}, "The only way back in if site data is cleared.")),
        ),
        h("div", { class: "stack" }, recoveryInput, h("div", { class: "row" }, recoveryBtn), recoveryOut),
      ),
      h(
        "div",
        { class: "card", style: { borderColor: "color-mix(in srgb, var(--danger) 30%, transparent)" } },
        h("div", { class: "card-head" }, h("div", {}, h("h4", {}, "Danger zone"), h("p", {}, "Deletes every file, app, setting and account on this device."))),
        h("div", { class: "row", style: { gap: "8px" } }, resetInput, resetBtn),
      ),
    );
  }

  /* ----------------------------------------------------------- browser --- */
  function renderBrowser() {
    const settings = getSettings();
    const custom = h("input", { class: "input mono", value: settings.wispUrl, placeholder: "wss://relay.example/wisp/" });
    const status = h("div", { class: "hint" }, "Relays are websocket endpoints that speak the wisp protocol.");
    const list = h("div", { class: "stack", style: { gap: "2px" } });

    const testOne = async (url) => {
      status.textContent = `probing ${url}…`;
      const result = await probeWisp(url);
      status.textContent = result.ok ? `${url} answered in ${result.ms} ms` : `${url} did not answer — blocked or offline`;
      status.style.color = result.ok ? "var(--ok)" : "var(--danger)";
      return result;
    };

    const renderList = () =>
      list.replaceChildren(
        ...WISP_PRESETS.map((preset) =>
          h(
            "div",
            { class: "wisp-option" },
            icon(settings.wispUrl === preset.url ? "check" : "globe"),
            h("span", { class: "grow", style: { fontFamily: "var(--mono)", fontSize: "10.5px" } }, preset.url),
            h("span", { class: "lat" }, preset.note),
            h(
              "button",
              {
                class: "btn small",
                type: "button",
                onclick: async () => {
                  saveSettings({ wispUrl: preset.url });
                  custom.value = preset.url;
                  await testOne(preset.url);
                  render();
                },
              },
              "Use",
            ),
          ),
        ),
      );
    renderList();

    const searchSelect = h(
      "select",
      {
        class: "select",
        onchange: (event) => saveSettings({ searchEngine: event.target.value }),
      },
      ...[
        ["duckduckgo", "DuckDuckGo"],
        ["google", "Google"],
        ["bing", "Bing"],
        ["brave", "Brave"],
      ].map(([value, label]) => h("option", { value, selected: settings.searchEngine === value }, label)),
    );

    return h(
      "div",
      {},
      h("h2", {}, "Browser & network"),
      h("p", { class: "section-sub" }, "Veltriax proxies pages through wisp relays using Scramjet, bare-mux and a transport that speaks TLS."),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("div", {}, h("h4", {}, "Transport"), h("p", {}, "curl handles strict sites; epoxy is quicker but large sites reset its HTTP/2 streams."))),
        h(
          "div",
          { class: "row", style: { gap: "8px" } },
          ...Object.values(TRANSPORTS).map((item) =>
            h(
              "button",
              {
                class: `btn small${settings.wispTransport === item.id ? " primary" : ""}`,
                type: "button",
                title: item.blurb,
                onclick: () => {
                  saveSettings({ wispTransport: item.id });
                  render();
                },
              },
              item.label,
              h("span", { class: "hint", style: { marginLeft: "6px" } }, item.note),
            ),
          ),
        ),
        h("p", { class: "hint", style: { marginTop: "8px" } }, TRANSPORTS[settings.wispTransport]?.blurb || TRANSPORTS.curl.blurb),
      ),
      h(
        "div",
        { class: "card", style: { marginTop: "14px" } },
        h(
          "div",
          { class: "card-head" },
          h("div", {}, h("h4", {}, "Cookies"), h("p", {}, "Sites keep their own cookies in the proxy jar. Turn this off to start every session signed out.")),
        ),
        h(
          "div",
          { class: "row", style: { gap: "8px", alignItems: "center" } },
          h(
            "button",
            {
              class: `btn small${settings.keepCookies ? " primary" : ""}`,
              type: "button",
              onclick: () => {
                saveSettings({ keepCookies: !settings.keepCookies });
                render();
              },
            },
            settings.keepCookies ? "Remember cookies" : "Forget on start",
          ),
          h(
            "button",
            {
              class: "btn small",
              type: "button",
              onclick: async () => {
                const removed = await clearCookies();
                status.textContent = removed ? `${removed} cookie(s) cleared.` : "No cookies stored.";
              },
            },
            icon("trash"),
            "Clear jar now",
          ),
        ),
        h("p", { class: "hint", style: { marginTop: "8px" } }, "Per-site cookie control lives in Veltriax: the “site” chip in the toolbar."),
      ),
      h(
        "div",
        { class: "card", style: { marginTop: "14px" } },
        h("div", { class: "card-head" }, h("div", {}, h("h4", {}, "Wisp relay"), h("p", {}, "Presets are ordered by the community relay list (mages.io first). Self-host with wisp-js for privacy."))),
        list,
        h("div", { class: "row", style: { gap: "8px", marginTop: "12px" } }, custom, h("button", { class: "btn small", type: "button", onclick: async () => {
          const url = custom.value.trim();
          if (!url.startsWith("wss://") && !url.startsWith("ws://")) {
            status.textContent = "A relay URL must start with wss:// or ws://";
            return;
          }
          saveSettings({ wispUrl: url });
          await testOne(url);
          renderList();
        } }, "Use")),
        h(
          "div",
          { class: "row", style: { gap: "8px", marginTop: "10px" } },
          h(
            "button",
            {
              class: "btn small",
              type: "button",
              onclick: async () => {
                status.textContent = "probing all relays…";
                for (const preset of WISP_PRESETS) {
                  const result = await probeWisp(preset.url, 3200);
                  if (result.ok) {
                    saveSettings({ wispUrl: preset.url });
                    custom.value = preset.url;
                    status.textContent = `fastest reachable: ${preset.url} (${result.ms} ms)`;
                    status.style.color = "var(--ok)";
                    render();
                    return;
                  }
                }
                status.textContent = "no relay answered from this network";
                status.style.color = "var(--danger)";
              },
            },
            icon("scan"),
            "Autodetect",
          ),
        ),
        status,
      ),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("h4", {}, "Search engine")),
        h("div", { class: "field" }, h("label", {}, "Used by the omnibox and new tabs"), searchSelect),
      ),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("h4", {}, "How the proxy works")),
        h(
          "div",
          { class: "hint", style: { lineHeight: "1.7" } },
          "A service worker intercepts navigations under /scram/service/, Scramjet rewrites every URL in the response, and the transport (bare-mux + epoxy over wisp) opens the real TCP connection from the relay server. The relay can see your traffic — pick one you trust.",
        ),
      ),
    );
  }

  /* ----------------------------------------------------------- storage --- */
  function renderAi() {
    const prefs = readAiPrefs();
    const usage = h("div", { class: "hint" }, "Reading the model cache…");
    const model = modelById(prefs.modelId);

    const modelSelect = h(
      "select",
      {
        class: "select",
        onchange: (event) => {
          writeAiPrefs({ modelId: event.currentTarget.value });
          desktop.toasts.info("Default model set", modelById(event.currentTarget.value).label);
          render();
        },
      },
      ...AI_MODELS.map((entry) => h("option", { value: entry.id, selected: entry.id === prefs.modelId }, entry.label)),
    );

    const personaSelect = h(
      "select",
      {
        class: "select",
        onchange: (event) => writeAiPrefs({ personaId: event.currentTarget.value }),
      },
      ...PERSONAS.map((entry) => h("option", { value: entry.id, selected: entry.id === prefs.personaId }, entry.label)),
    );

    const visionSelect = h(
      "select",
      {
        class: "select",
        onchange: (event) => {
          writeAiPrefs({ visionId: event.currentTarget.value });
          desktop.toasts.info("Vision model set", visionModelById(event.currentTarget.value).label);
          render();
        },
      },
      ...VISION_MODELS.map((entry) => h("option", { value: entry.id, selected: entry.id === prefs.visionId }, entry.label)),
    );

    const tempValue = h("span", { class: "mono" }, prefs.temperature.toFixed(1));
    const temp = h("input", {
      class: "range",
      type: "range",
      min: "0",
      max: "1.4",
      step: "0.1",
      value: String(prefs.temperature),
      oninput: (event) => {
        const value = Number(event.currentTarget.value);
        tempValue.textContent = value.toFixed(1);
        writeAiPrefs({ temperature: value });
      },
    });

    weightCacheReport().then((report) => {
      if (!report.supported) {
        usage.textContent = "This browser cannot report its model cache.";
        return;
      }
      if (!report.entries.length) {
        usage.textContent = `No model downloaded yet · ${model.label} is about ${sizeLabel(model, "webgpu")} on first load.`;
        return;
      }
      const files = report.entries.reduce((sum, entry) => sum + entry.files, 0);
      usage.textContent = `${files} cached file(s) · ${report.bytes ? formatBytes(report.bytes) : "size not reported"} — kept in Cache Storage, safe to clear.`;
    });

    const clearBtn = h("button", { class: "btn small danger", type: "button" }, icon("trash"), "Clear downloaded weights");
    clearBtn.addEventListener("click", async () => {
      const removed = await clearWeights();
      desktop.toasts.success("Model cache cleared", removed ? `${removed} bucket(s) removed.` : "Nothing was cached.");
      render();
    });

    return h(
      "div",
      {},
      h("h2", {}, "Veltrion AI"),
      h("p", { class: "section-sub" }, "Qwen 3 0.6B runs in this tab. The engine ships with Veltrion; the weights are downloaded once from Hugging Face and then answered from the browser cache, offline."),
      h("div", { class: "field" }, h("label", {}, "Default model"), modelSelect),
      h("div", { class: "field" }, h("label", {}, "Default persona"), personaSelect),
      h("div", { class: "field" }, h("label", {}, "Vision model"), visionSelect),
      h("div", { class: "field" }, h("label", {}, "Creativity (temperature)"), h("div", { class: "row" }, temp, tempValue)),
      toggleRow(
        "Read my files",
        "When a question looks like it is about something in your home folder, the assistant is handed the few files that match. The index never leaves the tab.",
        prefs.grounding,
        (value) => writeAiPrefs({ grounding: value }),
      ),
      toggleRow(
        "Show reasoning",
        "Qwen 3 thinks before answering. Off by default: the scratchpad is folded into a Reasoning block, not printed into the reply.",
        prefs.showThinking,
        (value) => writeAiPrefs({ showThinking: value }),
      ),
      h("h3", {}, "Model storage"),
      usage,
      h("div", { class: "row", style: { marginTop: "10px" } }, clearBtn, h("button", { class: "btn small", type: "button", onclick: () => desktop.openApp("ai") }, icon("psychology"), "Open Veltrion AI")),
      h("p", { class: "hint" }, "Nothing you type is uploaded. The only network request the assistant makes is the one-time weight download."),
    );
  }

  function renderStorage() {
    const host = h("div", {});
    const appsHost = h("div", { class: "installed-list" });
    const meter = h("div", { class: "meter" }, h("i", { style: { width: "0%" } }));
    const stats = h("div", { class: "stat-grid" });

    (async () => {
      const usage = await fs.usage();
      const apps = await idbAll("apps");
      let estimate = null;
      try {
        estimate = await navigator.storage?.estimate?.();
      } catch {
        /* ignore */
      }
      const quota = estimate?.quota || 0;
      const used = estimate?.usage || usage.total;
      meter.firstChild.style.width = quota ? `${Math.min(100, (used / quota) * 100)}%` : "8%";
      stats.replaceChildren(
        h("div", { class: "stat" }, h("div", { class: "k" }, "Virtual files"), h("div", { class: "v" }, formatBytes(usage.total))),
        h("div", { class: "stat" }, h("div", { class: "k" }, "Browser quota"), h("div", { class: "v" }, quota ? formatBytes(quota) : "—")),
        h("div", { class: "stat" }, h("div", { class: "k" }, "Apps"), h("div", { class: "v" }, String(apps.length))),
        h("div", { class: "stat" }, h("div", { class: "k" }, "Records"), h("div", { class: "v" }, String(usage.count))),
      );
      if (!apps.length) appsHost.append(h("div", { class: "hint" }, "No marketplace apps installed yet."));
      else
        appsHost.replaceChildren(
          ...apps.map((app) =>
            h(
              "div",
              { class: "installed-item" },
              h("span", { class: "app-icon", style: { "--app-color": app.color || "var(--accent)" } }, icon(app.icon || "cube")),
              h("div", { class: "meta" }, h("b", {}, app.name), h("span", {}, `${app.language} · ${formatBytes(app.size || 0)}`)),
              h("button", { class: "btn small", type: "button", onclick: () => desktop.openApp(app.id) }, "Open"),
              h("button", { class: "icon-btn", type: "button", onclick: () => desktop.uninstallApp(app.id).then(() => render()), "aria-label": "Uninstall" }, icon("trash")),
            ),
          ),
        );
    })();

    const exportBtn = h("button", { class: "btn small", type: "button" }, icon("download"), "Export backup");
    exportBtn.addEventListener("click", async () => {
      const payload = {
        format: "veltrion-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        settings: getSettings(),
        account: getAccount(),
        files: await fs.exportTree(),
        apps: await idbAll("apps"),
      };
      const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = h("a", { href: url, download: `veltrion-backup-${Date.now()}.json` });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      desktop.toasts.success("Backup exported", "Keep the .json somewhere safe.");
    });

    const importInput = h("input", { type: "file", accept: "application/json", style: { display: "none" } });
    importInput.addEventListener("change", async () => {
      const file = importInput.files?.[0];
      if (!file) return;
      try {
        const payload = JSON.parse(await file.text());
        if (payload.format !== "veltrion-backup") throw new Error("Not a Veltrion backup");
        await fs.importTree(payload.files || [], { merge: false });
        if (payload.account) await saveAccount(payload.account);
        if (payload.settings) saveSettings(payload.settings);
        for (const app of payload.apps || []) {
          await idbPut("apps", app);
        }
        await desktop.refreshInstalled();
        desktop.toasts.success("Backup restored", "Reloading…");
        setTimeout(() => location.reload(), 1200);
      } catch (error) {
        desktop.toasts.error("Restore failed", error.message);
      }
    });
    host.append(importInput);

    return h(
      "div",
      {},
      h("h2", {}, "Apps & storage"),
      h("p", { class: "section-sub" }, "Everything is stored in IndexedDB on this device. Backups are a single JSON file."),
      stats,
      meter,
      h("div", { class: "hint", style: { marginTop: "8px" } }, "Used across the browser origin, including the OS itself."),
      h(
        "div",
        { class: "card", style: { marginTop: "16px" } },
        h(
          "div",
          { class: "card-head" },
          h("div", {}, h("h4", {}, "Backup"), h("p", {}, "Files, apps, settings and the account record.")),
          h(
            "div",
            { class: "row", style: { gap: "8px" } },
            exportBtn,
            h("button", { class: "btn small", type: "button", onclick: () => importInput.click() }, icon("upload"), "Restore"),
          ),
        ),
      ),
      h("div", { class: "card" }, h("div", { class: "card-head" }, h("h4", {}, "Installed apps")), appsHost),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("div", {}, h("h4", {}, "Maintenance"), h("p", {}, "Clear caches without touching your files."))),
        h(
          "div",
          { class: "row", style: { gap: "8px", flexWrap: "wrap" } },
          h(
            "button",
            {
              class: "btn small",
              type: "button",
              onclick: () => {
                localStorage.removeItem("veltrion.history");
                localStorage.removeItem("veltrion.bookmarks");
                desktop.toasts.success("Browsing data cleared", "History and bookmarks removed.");
              },
            },
            "Clear browsing data",
          ),
          h(
            "button",
            {
              class: "btn small",
              type: "button",
              onclick: async () => {
                if (!navigator.serviceWorker) return;
                const registrations = await navigator.serviceWorker.getRegistrations();
                for (const registration of registrations) await registration.unregister();
                desktop.toasts.info("Service worker removed", "Reload to reinstall the proxy worker.");
              },
            },
            "Reset proxy worker",
          ),
          h(
            "button",
            {
              class: "btn small",
              type: "button",
              onclick: () => {
                resetSettings();
                desktop.toasts.success("Appearance reset", "Defaults restored.");
                render();
              },
            },
            "Reset appearance",
          ),
        ),
      ),
    );
  }

  /* ------------------------------------------------------------ system --- */
  function renderSystem() {
    const ua = navigator.userAgent;
    return h(
      "div",
      {},
      h("h2", {}, "System"),
      h("p", { class: "section-sub" }, "Veltrion OS 1.1 · neon kernel · running in your browser."),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("h4", {}, "About this device")),
        h(
          "dl",
          { class: "kv" },
          h("dt", {}, "Version"),
          h("dd", {}, VERSION.full),
          h("dt", {}, "Kernel"),
          h("dd", {}, "veltrion-neon 1.0.0"),
          h("dt", {}, "Engine"),
          h("dd", {}, ua.includes("Firefox") ? "Gecko" : ua.includes("Safari") && !ua.includes("Chrome") ? "WebKit" : "Blink"),
          h("dt", {}, "Logical cores"),
          h("dd", {}, String(navigator.hardwareConcurrency || "unknown")),
          h("dt", {}, "Device memory"),
          h("dd", {}, navigator.deviceMemory ? `${navigator.deviceMemory} GB` : "not reported"),
          h("dt", {}, "Screen"),
          h("dd", {}, `${window.screen.width}×${window.screen.height} @ ${window.devicePixelRatio}x`),
          h("dt", {}, "Language"),
          h("dd", {}, navigator.language),
        ),
      ),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("h4", {}, "Keyboard shortcuts")),
        ...SHORTCUTS.map(([keys, description]) =>
          h(
            "div",
            { class: "setting-row", style: { padding: "9px 0" } },
            h("div", { class: "grow", style: { fontSize: "12.5px" } }, description),
            h("span", { class: "chip mono" }, keys),
          ),
        ),
      ),
      h(
        "div",
        { class: "card" },
        h("div", { class: "card-head" }, h("h4", {}, "Credits")),
        h(
          "div",
          { class: "credit-list" },
          h("div", {}, h("b", {}, "Veltrion OS"), " — design, shell, marketplace and runtimes."),
          h("div", {}, h("b", {}, "Scramjet"), " — Mercury Workshop's proxy engine: URL rewriting plus the service-worker runtime."),
          h("div", {}, h("b", {}, "libcurl.js & epoxy"), " — the two TLS transports the browser can switch between."),
          h("div", {}, h("b", {}, "wisp-js"), " — the relay protocol behind Veltriax."),
          h("div", {}, h("b", {}, "Pyodide"), " — CPython in WebAssembly."),
          h("div", {}, h("b", {}, "fengari / luau-web"), " — Lua and Luau runtimes."),
          h("div", {}, h("b", {}, "three.js"), " — the boot sequence."),
        ),
      ),
      h(
        "div",
        { class: "card" },
        h(
          "div",
          { class: "row", style: { gap: "10px" } },
          icon("info"),
          h(
            "div",
            { class: "grow" },
            h("div", { style: { fontSize: "12.5px", fontWeight: 600 } }, "Veltrion is a local-first toy OS"),
            h("div", { class: "hint" }, "Do not store secrets you cannot lose. Keep your recovery key."),
          ),
          h("button", { class: "btn small", type: "button", onclick: () => desktop.openApp("about") }, "About page"),
        ),
      ),
    );
  }

  function render() {
    clear(pane);
    const view = { appearance: renderAppearance, account: renderAccount, ai: renderAi, browser: renderBrowser, storage: renderStorage, system: renderSystem }[section];
    pane.append(view ? view() : renderAppearance());
  }

  renderNav();
  render();
  return {};
}
