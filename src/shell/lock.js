/**
 * Lock screen. One password field, a clock, and a way back in with the
 * recovery key if the profile data was wiped.
 */
import { h, sleep } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { getAccount, setSession } from "../core/store.js";
import { normalizeRecoveryKey, reclaimProfile, verifyPassword, verifyRecoveryKey } from "../core/accounts.js";

const hueGradient = (hue = 280) =>
  `linear-gradient(150deg, hsl(${hue} 85% 65%), hsl(${(hue + 55) % 360} 85% 58%))`;

export function createLockScreen(desktop, { onUnlock, mode = "lock" } = {}) {
  const account = getAccount();
  const root = h("div", { class: "lock", role: "dialog", "aria-label": "Locked" });
  const inner = h("div", { class: "lock-inner" });
  root.append(inner);

  const clock = h("div", { class: "time" });
  const date = h("div", { class: "date" });

  function tick() {
    const now = new Date();
    clock.textContent = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: false });
    date.textContent = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  }
  tick();
  const timer = setInterval(tick, 1000);

  function header(title) {
    return [
      h("div", { class: "lock-clock" }, clock, date),
      h(
        "div",
        { class: "lock-avatar", style: { background: hueGradient(account?.avatar?.hue ?? 280) } },
        account?.avatar?.glyph || "V",
      ),
      h("div", { class: "lock-name" }, title),
    ];
  }

  function showMain() {
    const passInput = h("input", {
      type: "password",
      placeholder: "Password",
      autocomplete: "current-password",
      "aria-label": "Password",
    });
    const error = h("div", { class: "error-text", style: { textAlign: "center" } });

    const submit = async () => {
      error.textContent = "";
      const value = passInput.value;
      const ok = account?.verifier ? await verifyPassword(value, account) : !value;
      if (!ok) {
        error.textContent = "Incorrect password";
        inner.classList.add("shake");
        setTimeout(() => inner.classList.remove("shake"), 450);
        passInput.select();
        return;
      }
      setSession(account?.username || "guest");
      await dismiss();
      onUnlock?.();
    };

    passInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") submit();
    });

    const hint = account?.verifier
      ? null
      : h("div", { class: "lock-hint" }, "This profile has no password — press Enter to continue.");

    const children = [
      ...header(account?.displayName || account?.username || "Guest"),
      h(
        "div",
        { class: "lock-form" },
        passInput,
        h("button", { class: "btn primary", type: "button", "aria-label": "Unlock", onclick: submit }, icon("chevron")),
      ),
      error,
      hint,
      h(
        "div",
        { class: "lock-links" },
        h("button", { class: "linkish", type: "button", onclick: showRecovery }, "Use a recovery key"),
        h("button", { class: "linkish", type: "button", onclick: () => desktop.restart() }, "Restart"),
      ),
    ].filter(Boolean);

    inner.replaceChildren(...children);
    setTimeout(() => passInput.focus(), 250);
  }

  function showRecovery() {
    const keyInput = h("input", {
      class: "input mono",
      placeholder: "VELT-XXXXX-XXXXX-XXXXX",
      style: { textTransform: "uppercase", letterSpacing: "0.08em" },
    });
    const userInput = h("input", { class: "input", placeholder: "username", value: account?.username || "" });
    const passInput = h("input", { class: "input", type: "password", placeholder: "new password" });
    const error = h("div", { class: "error-text" });

    const go = async () => {
      error.textContent = "";
      try {
        const normalized = normalizeRecoveryKey(keyInput.value);
        if (!normalized) throw new Error("That key does not look right");
        const check = await verifyRecoveryKey(normalized);
        if (!check.ok) throw new Error(check.reason);
        if (passInput.value.length < 6) throw new Error("Choose a password with at least 6 characters");
        await reclaimProfile(normalized, {
          password: passInput.value,
          username: userInput.value.trim() || undefined,
        });
        await dismiss();
        onUnlock?.({ reclaimed: true });
      } catch (err) {
        error.textContent = err.message;
      }
    };

    keyInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") go();
    });

    inner.replaceChildren(
      h("div", { class: "lock-clock" }, clock, date),
      h("div", { class: "lock-avatar", style: { background: hueGradient(account?.avatar?.hue ?? 280) } }, icon("key")),
      h("div", { class: "lock-name" }, "Recover this profile"),
      h("div", { class: "lock-hint" }, "Type the recovery key you saved during setup, plus a new password."),
      h("div", { class: "stack", style: { width: "100%" } }, keyInput, userInput, passInput, error),
      h("button", { class: "btn primary", type: "button", onclick: go }, "Recover and unlock"),
      h(
        "button",
        { class: "linkish", type: "button", style: { justifySelf: "center" }, onclick: showMain },
        "Back to password",
      ),
    );
    setTimeout(() => keyInput.focus(), 200);
  }

  async function dismiss() {
    clearInterval(timer);
    root.classList.add("leaving");
    await sleep(380);
    root.remove();
  }

  showMain();
  return {
    el: root,
    destroy() {
      clearInterval(timer);
      root.remove();
    },
  };
}
