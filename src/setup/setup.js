/**
 * Veltrion OS — first run.
 *
 * Five short steps: who you are, how you unlock, how it looks, the recovery key
 * that survives a cleared browser, then the desktop.
 */
import { h, sleep } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { getSettings, saveSettings } from "../core/store.js";
import {
  AVATAR_GLYPHS,
  createAccount,
  normalizeRecoveryKey,
  passwordStrength,
  generateRecoveryKey as generateRecoveryKeySync,
  randomAvatar,
  reclaimProfile,
  validateUsername,
  verifyRecoveryKey,
} from "../core/accounts.js";
import { seedHome } from "../core/fs.js";
import { THEMES, WALLPAPERS, applyTheme, mountWallpaper, previewWallpaper, themeById } from "../theme/themes.js";

const STEPS = [
  { id: "welcome", label: "Welcome" },
  { id: "identity", label: "Identity" },
  { id: "security", label: "Security" },
  { id: "style", label: "Appearance" },
  { id: "recovery", label: "Recovery" },
  { id: "ready", label: "Launch" },
];

const hueColor = (hue) => `hsl(${hue} 85% 62%)`;

export function runSetup(host, { onDone } = {}) {
  const settings = getSettings();
  const state = {
    step: 0,
    mode: "create",
    username: "",
    displayName: "",
    avatar: randomAvatar(),
    password: "",
    confirm: "",
    lockOnBoot: true,
    theme: settings.theme || "violet",
    wallpaper: settings.wallpaper || "aurora",
    recoveryKey: null,
    acknowledged: false,
    restoreKey: "",
    restorePassword: "",
    busy: false,
    error: "",
  };

  const root = h("div", { class: "setup" });
  host.append(root);
  const bg = h("div", { class: "setup-bg" });
  root.append(bg);
  const wallpaper = mountWallpaper(bg, { ...settings, theme: state.theme, wallpaper: state.wallpaper });

  const rail = h("nav", { class: "setup-rail" });
  const body = h("div", { class: "setup-body" });
  const card = h("div", { class: "setup-card rim" }, rail, body);
  root.append(card);

  const stepHost = h("div", { class: "setup-step" });
  const dots = h("div", { class: "setup-dots" }, STEPS.map(() => h("i")));
  const backBtn = h("button", { class: "btn ghost", type: "button" }, "Back");
  const nextBtn = h("button", { class: "btn primary", type: "button" }, "Continue");
  const actions = h(
    "div",
    { class: "setup-actions" },
    dots,
    h("div", { class: "spacer" }),
    backBtn,
    nextBtn,
  );
  body.append(stepHost, actions);

  /* ------------------------------------------------------------- rail --- */
  function renderRail() {
    rail.replaceChildren(
      h(
        "div",
        { class: "rail-brand" },
        h("span", { class: "mark" }, "V"),
        h("span", {}, "Veltrion"),
      ),
      ...STEPS.map((step, index) =>
        h(
          "div",
          {
            class: ["rail-item", index === state.step && "active", index < state.step && "done"].filter(Boolean).join(" "),
          },
          h("span", { class: "dot-index" }, index < state.step ? "✓" : String(index + 1)),
          h("span", {}, step.label),
        ),
      ),
    );
    [...dots.children].forEach((dot, index) => dot.classList.toggle("on", index <= state.step));
  }

  function setTheme(themeId) {
    state.theme = themeId;
    applyTheme({ ...getSettings(), theme: themeId, wallpaper: state.wallpaper });
    wallpaper.setTheme(themeId);
    render();
  }

  function setWallpaper(id) {
    state.wallpaper = id;
    wallpaper.setWallpaper(id);
    render();
  }

  /* ------------------------------------------------------------ parts --- */
  function avatarCircle(size = 72) {
    return h(
      "div",
      {
        class: "avatar-preview",
        style: {
          background: `linear-gradient(150deg, ${hueColor(state.avatar.hue)}, ${hueColor((state.avatar.hue + 60) % 360)})`,
          width: `${size}px`,
          height: `${size}px`,
          fontSize: `${size * 0.38}px`,
        },
      },
      state.avatar.glyph,
    );
  }

  function avatarPicker() {
    const glyphs = h(
      "div",
      { class: "glyph-picker" },
      AVATAR_GLYPHS.map((glyph) =>
        h(
          "button",
          {
            class: ["glyph-choice", state.avatar.glyph === glyph && "active"].filter(Boolean).join(" "),
            type: "button",
            onclick: () => {
              state.avatar = { ...state.avatar, glyph };
              render();
            },
          },
          glyph,
        ),
      ),
    );

    const marker = h("i", { style: { left: `${(state.avatar.hue / 360) * 100}%` } });
    const track = h("div", { class: "hue-track" }, marker);
    track.addEventListener("pointerdown", (event) => {
      const rect = track.getBoundingClientRect();
      const move = (moveEvent) => {
        const ratio = Math.min(1, Math.max(0, (moveEvent.clientX - rect.left) / rect.width));
        marker.style.left = `${ratio * 100}%`;
        state.avatar = { ...state.avatar, hue: Math.round(ratio * 359) };
        preview.replaceWith(avatarCircle(72));
        preview = stepHost.querySelector(".avatar-preview");
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        render();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      move(event);
    });

    let preview = avatarCircle(72);
    const wrap = h(
      "div",
      { class: "avatar-picker" },
      preview,
      h("div", { class: "grow stack", style: { gap: "10px" } }, glyphs, track),
    );
    return wrap;
  }

  /* ------------------------------------------------------------- steps --- */
  function stepWelcome() {
    return h(
      "div",
      {},
      h("h1", {}, "Welcome to Veltrion OS"),
      h(
        "p",
        { class: "lede" },
        "A complete desktop that lives in a browser tab — windowed apps, a virtual filesystem, four language runtimes and a marketplace that installs nearly anything.",
      ),
      h(
        "div",
        { class: "stack", style: { marginTop: "26px", maxWidth: "460px" } },
        h(
          "div",
          { class: "card" },
          h(
            "div",
            { class: "row", style: { gap: "12px" } },
            h("span", { class: "app-icon", style: { "--app-color": "var(--accent)" } }, icon("rocket")),
            h(
              "div",
              { class: "grow" },
              h("h4", { style: { fontSize: "13px", fontWeight: 620 } }, "No instalation, no account servers"),
              h(
                "p",
                { style: { fontSize: "11.5px", color: "var(--dim)", marginTop: "2px" } },
                "Everything stays on this device. Your password is hashed locally.",
              ),
            ),
          ),
        ),
        h(
          "div",
          { class: "card" },
          h(
            "div",
            { class: "row", style: { gap: "12px" } },
            h("span", { class: "app-icon", style: { "--app-color": "var(--accent-2)" } }, icon("key")),
            h(
              "div",
              { class: "grow" },
              h("h4", { style: { fontSize: "13px", fontWeight: 620 } }, "A recovery key you keep"),
              h(
                "p",
                { style: { fontSize: "11.5px", color: "var(--dim)", marginTop: "2px" } },
                "Clear your cookies and the key still brings your profile back.",
              ),
            ),
          ),
        ),
      ),
      h(
        "div",
        { class: "setup-links" },
        h(
          "button",
          {
            class: "linkish",
            type: "button",
            onclick: () => {
              state.mode = "restore";
              render();
            },
          },
          "I already have a profile — restore with a recovery key",
        ),
      ),
    );
  }

  function stepRestore() {
    const keyInput = h("input", {
      class: "input mono",
      placeholder: "VELT-XXXXX-XXXXX-XXXXX",
      value: state.restoreKey,
      style: { letterSpacing: "0.08em", textTransform: "uppercase" },
      onInput: (event) => {
        state.restoreKey = event.target.value;
      },
    });
    const userInput = h("input", {
      class: "input",
      placeholder: "username (optional)",
      value: state.username,
      onInput: (event) => {
        state.username = event.target.value;
      },
    });
    const passInput = h("input", {
      class: "input",
      type: "password",
      placeholder: "new password",
      onInput: (event) => {
        state.restorePassword = event.target.value;
      },
    });

    return h(
      "div",
      {},
      h("h1", {}, "Restore your profile"),
      h(
        "p",
        { class: "lede" },
        "Enter the recovery key from your setup screen. Veltrion will rebuild the account on this device, and you can set a fresh password.",
      ),
      h(
        "div",
        { class: "setup-restore" },
        h("div", { class: "field" }, h("label", {}, "Recovery key"), keyInput),
        h("div", { class: "field" }, h("label", {}, "Username"), userInput),
        h("div", { class: "field" }, h("label", {}, "New password"), passInput),
        state.error ? h("div", { class: "error-text" }, state.error) : null,
        h(
          "button",
          {
            class: "linkish",
            type: "button",
            style: { justifySelf: "start" },
            onclick: () => {
              state.mode = "create";
              state.error = "";
              render();
            },
          },
          "Back to creating a new profile",
        ),
      ),
    );
  }

  function stepIdentity() {
    const userInput = h("input", {
      class: "input",
      placeholder: "e.g. nova",
      value: state.username,
      autocomplete: "off",
      spellcheck: "false",
      onInput: (event) => {
        state.username = event.target.value.trim();
        const problem = state.username ? validateUsername(state.username) : null;
        errorEl.textContent = problem || "";
        state.error = problem || "";
        if (state.displayName === "" || displayNameAuto) {
          state.displayName = state.username;
          nameInput.value = state.username;
        }
      },
    });
    let displayNameAuto = true;
    const nameInput = h("input", {
      class: "input",
      placeholder: "What should Veltrion call you?",
      value: state.displayName,
      onInput: (event) => {
        displayNameAuto = false;
        state.displayName = event.target.value;
      },
    });
    const errorEl = h("div", { class: "error-text" }, state.error);

    return h(
      "div",
      {},
      h("h1", {}, "Who is using this desktop?"),
      h(
        "p",
        { class: "lede" },
        "Your username names your home folder and your terminal prompt. It never leaves this device.",
      ),
      h(
        "div",
        { class: "setup-fields" },
        h(
          "div",
          { class: "row", style: { gap: "20px", alignItems: "flex-start" } },
          avatarPicker(),
        ),
        h("div", { class: "field" }, h("label", {}, "Username"), userInput, errorEl),
        h("div", { class: "field" }, h("label", {}, "Display name"), nameInput),
      ),
    );
  }

  function stepSecurity() {
    const meter = h("div", { class: "strength-bar" }, Array.from({ length: 5 }, () => h("i")));
    const strengthText = h("span", {}, "Add a password");
    const hintText = h("span", {}, "");
    const errorEl = h("div", { class: "error-text" });

    const update = () => {
      const { score, label, hint } = passwordStrength(state.password);
      [...meter.children].forEach((bar, index) => {
        const active = index < score;
        bar.style.background = active
          ? score <= 2
            ? "var(--danger)"
            : score <= 4
              ? "var(--warn)"
              : "var(--ok)"
          : "";
      });
      strengthText.textContent = state.password ? label : "Add a password";
      hintText.textContent = hint;
      if (state.confirm && state.confirm !== state.password) {
        errorEl.textContent = "Passwords do not match";
      } else {
        errorEl.textContent = "";
      }
    };

    const passInput = h("input", {
      class: "input",
      type: "password",
      placeholder: "Password",
      autocomplete: "new-password",
      value: state.password,
      onInput: (event) => {
        state.password = event.target.value;
        update();
      },
    });
    const confirmInput = h("input", {
      class: "input",
      type: "password",
      placeholder: "Repeat password",
      autocomplete: "new-password",
      value: state.confirm,
      onInput: (event) => {
        state.confirm = event.target.value;
        update();
      },
    });

    const lockToggle = h(
      "button",
      {
        class: `toggle${state.lockOnBoot ? " on" : ""}`,
        type: "button",
        role: "switch",
        "aria-checked": String(state.lockOnBoot),
        onclick: (event) => {
          state.lockOnBoot = !state.lockOnBoot;
          event.currentTarget.classList.toggle("on", state.lockOnBoot);
          event.currentTarget.setAttribute("aria-checked", String(state.lockOnBoot));
        },
      },
    );

    setTimeout(update, 0);

    return h(
      "div",
      {},
      h("h1", {}, "Lock your desktop"),
      h(
        "p",
        { class: "lede" },
        "The password is stretched with PBKDF2-SHA256 (160,000 rounds) and stays in this browser. Veltrion cannot recover it — that is what the recovery key is for.",
      ),
      h(
        "div",
        { class: "setup-fields" },
        h("div", { class: "field" }, h("label", {}, "Password"), passInput),
        h("div", { class: "field" }, h("label", {}, "Confirm"), confirmInput),
        h(
          "div",
          { class: "strength" },
          meter,
          h("div", { class: "strength-label" }, strengthText, hintText),
        ),
        errorEl,
        h(
          "div",
          { class: "row between", style: { paddingTop: "4px" } },
          h(
            "div",
            {},
            h("div", { style: { fontSize: "13px", fontWeight: 550 } }, "Ask for the password at boot"),
            h("div", { class: "hint" }, "Turn this off for a kiosk-style desktop."),
          ),
          lockToggle,
        ),
      ),
    );
  }

  function stepStyle() {
    const themeGrid = h(
      "div",
      { class: "setup-theme-grid" },
      THEMES.map((theme) =>
        h(
          "button",
          {
            class: ["setup-theme", state.theme === theme.id && "active"].filter(Boolean).join(" "),
            type: "button",
            onclick: () => setTheme(theme.id),
          },
          h("div", {
            class: "swatch",
            style: {
              background: `linear-gradient(135deg, ${theme.accent}, ${theme.accent2})`,
            },
          }),
          h("div", { class: "nm" }, theme.name),
        ),
      ),
    );

    const wallGrid = h("div", { class: "setup-wall-grid" });
    for (const wp of WALLPAPERS) {
      const canvas = h("canvas");
      const card = h(
        "button",
        {
          class: ["setup-wall", state.wallpaper === wp.id && "active"].filter(Boolean).join(" "),
          type: "button",
          title: wp.name,
          onclick: () => setWallpaper(wp.id),
        },
        canvas,
      );
      wallGrid.append(card);
      requestAnimationFrame(() => previewWallpaper(canvas, wp.id, state.theme));
    }

    return h(
      "div",
      {},
      h("h1", {}, "Make it yours"),
      h("p", { class: "lede" }, "Six neon accents and six procedural wallpapers. You can change all of this later in Settings."),
      h("div", { style: { marginTop: "22px" } }, h("div", { class: "sidebar-label", style: { padding: 0 } }, "Accent"), themeGrid),
      h("div", { style: { marginTop: "18px" } }, h("div", { class: "sidebar-label", style: { padding: 0 } }, "Wallpaper"), wallGrid),
      h(
        "div",
        { class: "hint", style: { marginTop: "18px" } },
        `Preview is live — this is ${themeById(state.theme).name} on ${WALLPAPERS.find((w) => w.id === state.wallpaper)?.name}.`,
      ),
    );
  }

  function stepRecovery() {
    if (!state.recoveryKey) state.recoveryKey = "VELT-•••••-•••••-•••••";
    const keyEl = h("code", {}, state.recoveryKey);
    const copyBtn = h(
      "button",
      {
        class: "btn small",
        type: "button",
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(state.recoveryKey);
            copyBtn.textContent = "Copied";
          } catch {
            copyBtn.textContent = "Copy manually";
          }
          setTimeout(() => (copyBtn.textContent = "Copy"), 1800);
        },
      },
      "Copy",
    );

    const download = () => {
      const body = [
        "VELTRION OS — RECOVERY KIT",
        "==========================",
        "",
        `Username : ${state.username || "(not set)"}`,
        `Issued   : ${new Date().toISOString()}`,
        "",
        `Recovery key: ${state.recoveryKey}`,
        "",
        "Keep this somewhere safe. If you clear your browser data,",
        "Veltrion → lock screen → “Use a recovery key” will rebuild",
        "your profile from this key.",
        "",
      ].join("\n");
      const blob = new Blob([body], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const link = h("a", { href: url, download: "veltrion-recovery-key.txt" });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    };

    const check = h("input", {
      type: "checkbox",
      checked: state.acknowledged,
      onchange: (event) => {
        state.acknowledged = event.target.checked;
        render();
      },
    });

    return h(
      "div",
      {},
      h("h1", {}, "Your recovery key"),
      h(
        "p",
        { class: "lede" },
        "This is the only way back in if site data is cleared — browsers wipe IndexedDB and localStorage together, and a local-only OS has nobody to email. Keep it offline.",
      ),
      h(
        "div",
        { class: "recovery-key rim" },
        keyEl,
        h("div", { class: "row", style: { gap: "6px" } }, copyBtn),
      ),
      h(
        "div",
        { class: "row", style: { gap: "10px", marginTop: "12px" } },
        h("button", { class: "btn small", type: "button", onclick: download }, icon("download"), "Save recovery kit"),
        h(
          "button",
          {
            class: "btn small ghost",
            type: "button",
            onclick: () => {
              state.recoveryKey = generateRecoveryKeySync();
              state.acknowledged = false;
              render();
            },
          },
          "Generate a different key",
        ),
      ),
      h("label", { class: "checkline" }, check, h("span", {}, "I have stored this key somewhere safe. I understand Veltrion cannot recover it for me.")),
      h(
        "div",
        { class: "card", style: { marginTop: "20px" } },
        h(
          "div",
          { class: "row", style: { gap: "10px" } },
          h("span", { style: { color: "var(--accent-2)" } }, icon("shield")),
          h(
            "p",
            { class: "hint", style: { margin: 0 } },
            "Veltrion also drops a one-year cookie beacon so a wiped profile can be recognised on this browser. Cookies and recovery keys together cover almost every accident.",
          ),
        ),
      ),
    );
  }

  function stepReady() {
    return h(
      "div",
      { class: "setup-ready" },
      h("div", { class: "big-mark" }, "V"),
      h("h1", {}, `All set, ${state.displayName || state.username || "traveller"}.`),
      h("p", { class: "lede", style: { textAlign: "center" } }, "Your desktop is built and waiting."),
      h(
        "div",
        { class: "launch-list" },
        h("div", {}, h("span", { class: "tick" }, "✓"), `Home folder /home/${state.username || "you"}`),
        h("div", {}, h("span", { class: "tick" }, "✓"), "Themes, wallpapers and accent applied"),
        h("div", {}, h("span", { class: "tick" }, "✓"), "Marketplace, Browser, Terminal ready"),
        h("div", {}, h("span", { class: "tick" }, "✓"), "Recovery key issued"),
      ),
    );
  }

  /* ------------------------------------------------------------- render --- */
  function render() {
    renderRail();
    let content;
    if (state.mode === "restore") content = stepRestore();
    else
      content = [
        stepWelcome,
        stepIdentity,
        stepSecurity,
        stepStyle,
        stepRecovery,
        stepReady,
      ][state.step]();

    stepHost.replaceChildren(content);

    const isRestore = state.mode === "restore";
    const isLast = !isRestore && state.step === STEPS.length - 1;
    backBtn.style.display = state.step === 0 && !isRestore ? "none" : "";
    backBtn.textContent = isRestore ? "Cancel" : "Back";
    nextBtn.textContent = isRestore ? "Restore profile" : isLast ? "Enter Veltrion" : "Continue";
    nextBtn.disabled = state.busy;
    if (state.busy) nextBtn.replaceChildren(h("span", { class: "spinner" }), "Working…");
    else nextBtn.textContent = isRestore ? "Restore profile" : isLast ? "Enter Veltrion" : "Continue";
  }

  /* ------------------------------------------------------------ nav --- */
  backBtn.addEventListener("click", () => {
    if (state.mode === "restore") {
      state.mode = "create";
      state.error = "";
      render();
      return;
    }
    if (state.step > 0) {
      state.step--;
      state.error = "";
      render();
    }
  });

  nextBtn.addEventListener("click", async () => {
    if (state.busy) return;
    if (state.mode === "restore") return doRestore();

    if (state.step === 1) {
      const problem = validateUsername(state.username);
      if (problem) {
        state.error = problem;
        render();
        return;
      }
      state.error = "";
    }

    if (state.step === 2) {
      if (state.password && state.password.length < 6) {
        state.error = "Use at least 6 characters, or leave it empty";
        render();
        return;
      }
      if (state.password !== state.confirm) {
        state.error = "Passwords do not match";
        render();
        return;
      }
      state.error = "";
    }

    if (state.step === 3) {
      prepareRecovery();
      state.step = 4;
      render();
      return;
    }

    if (state.step === 4 && !state.acknowledged) {
      const checkEl = stepHost.querySelector(".checkline");
      checkEl?.classList.add("shake");
      setTimeout(() => checkEl?.classList.remove("shake"), 500);
      return;
    }

    if (state.step === STEPS.length - 1) return finish();

    state.step++;
    render();
  });

  function prepareRecovery() {
    if (!state.recoveryKey) state.recoveryKey = generateRecoveryKeySync();
  }

  async function finish() {
    state.busy = true;
    render();
    try {
      if (!state.recoveryKey) state.recoveryKey = generateRecoveryKeySync();
      await createAccount({
        username: state.username,
        displayName: state.displayName || state.username,
        password: state.password,
        avatar: state.avatar,
        lockOnBoot: state.lockOnBoot && Boolean(state.password),
        recoveryKey: state.recoveryKey,
      });

      saveSettings({
        theme: state.theme,
        wallpaper: state.wallpaper,
        firstRunDone: true,
        bootSeen: true,
        lockOnBoot: state.lockOnBoot && Boolean(state.password),
        installedAt: Date.now(),
      });
      applyTheme(getSettings());
      await seedHome(state.username);
      await sleep(220);
      wallpaper.destroy();
      root.classList.add("leaving");
      root.style.transition = "opacity .5s ease, transform .6s ease";
      root.style.opacity = "0";
      root.style.transform = "scale(1.02)";
      await sleep(480);
      root.remove();
      onDone?.(state);
    } catch (error) {
      console.error(error);
      state.error = error.message || "Could not create the profile";
      state.busy = false;
      render();
    }
  }

  async function doRestore() {
    state.busy = true;
    state.error = "";
    render();
    try {
      const normalized = normalizeRecoveryKey(state.restoreKey);
      if (!normalized) throw new Error("That key does not look right (VELT-XXXXX-XXXXX-XXXXX)");
      const check = await verifyRecoveryKey(normalized);
      if (!check.ok) throw new Error(check.reason);
      if (!state.restorePassword || state.restorePassword.length < 6) {
        throw new Error("Choose a password with at least 6 characters");
      }
      const account = await reclaimProfile(normalized, {
        password: state.restorePassword,
        username: state.username || undefined,
        avatar: state.avatar,
      });
      saveSettings({ firstRunDone: true, bootSeen: true, lockOnBoot: true });
      await seedHome(account.username);
      wallpaper.destroy();
      root.remove();
      onDone?.({ ...state, username: account.username, mode: "restore" });
    } catch (error) {
      state.error = error.message || "Restore failed";
      state.busy = false;
      render();
    }
  }

  render();
  return { destroy: () => root.remove() };
}
