/**
 * Keyboard shortcut reference — opened with Ctrl+/ (or from the launcher).
 * One modal, grouped like a real OS cheat sheet.
 */
import { h } from "../core/dom.js";
import { icon } from "../core/icons.js";

const GROUPS = [
  {
    title: "Windows",
    items: [
      ["Super / Ctrl + Space", "Open the launcher"],
      ["Alt + Tab", "Switch windows"],
      ["Ctrl + W", "Close the focused window"],
      ["Ctrl + Enter", "Run code (Code Studio)"],
      ["Alt + F4", "Close window, or power menu"],
      ["Super + ← / →", "Snap the focused window to a half"],
      ["Super + ↑ / ↓", "Maximize / restore the focused window"],
    ],
  },
  {
    title: "Desks",
    items: [
      ["Ctrl + Alt + ← / →", "Previous / next desk"],
      ["Ctrl + Alt + 1…6", "Jump to a desk"],
      ["Ctrl + Alt + Shift + ← / →", "Move the focused window across desks"],
      ["Ctrl + Alt + N", "New desk"],
    ],
  },
  {
    title: "System",
    items: [
      ["Ctrl + Alt + L", "Lock the desktop"],
      ["Ctrl + Alt + T", "Open terminal"],
      ["Ctrl + /", "Show this cheat sheet"],
      ["Escape", "Close panels and overlays"],
    ],
  },
];

export function createShortcuts(desktop) {
  let overlay = null;

  function open() {
    if (overlay) return;
    overlay = h(
      "div",
      { class: "shortcuts-backdrop", role: "presentation", onclick: (event) => event.target === overlay && close() },
      h(
        "div",
        { class: "shortcuts", role: "dialog", "aria-label": "Keyboard shortcuts" },
        h(
          "header",
          { class: "shortcuts-head" },
          h("div", { class: "shortcuts-title" }, icon("cube"), "Keyboard shortcuts"),
          h("button", { class: "icon-btn", type: "button", "aria-label": "Close", onclick: () => close() }, icon("close")),
        ),
        h(
          "div",
          { class: "shortcuts-grid" },
          ...GROUPS.map((group) =>
            h(
              "section",
              { class: "shortcuts-group" },
              h("h4", {}, group.title),
              ...group.items.map(([keys, what]) =>
                h(
                  "div",
                  { class: "shortcut-row" },
                  h("span", { class: "shortcut-keys" }, ...keys.split(/( \+ )/).map((part) => (part === " + " ? "+" : h("kbd", {}, part)))),
                  h("span", { class: "shortcut-what" }, what),
                ),
              ),
            ),
          ),
        ),
        h("footer", { class: "shortcuts-foot" }, "Shortcuts are the same everywhere in Veltrion, including inside windows."),
      ),
    );
    document.body.append(overlay);

    const escape = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
      }
    };
    overlay._escape = escape;
    window.addEventListener("keydown", escape, true);
  }

  function close() {
    if (!overlay) return;
    if (overlay._escape) window.removeEventListener("keydown", overlay._escape, true);
    overlay.remove();
    overlay = null;
  }

  return { open, close, toggle: () => (overlay ? close() : open()), isOpen: () => Boolean(overlay) };
}
