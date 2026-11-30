/**
 * Floating context menu, positioned inside the viewport and dismissed on the
 * first outside click, Escape or scroll.
 */
import { h } from "../core/dom.js";
import { icon } from "../core/icons.js";

let current = null;

export function closeMenu() {
  current?.remove();
  current = null;
}

export function showMenu(x, y, items, host = document.body) {
  closeMenu();
  const menu = h("div", { class: "context-menu", role: "menu" });
  for (const item of items) {
    if (!item) continue;
    if (item.separator) {
      menu.append(h("hr"));
      continue;
    }
    const button = h(
      "button",
      {
        type: "button",
        role: "menuitem",
        class: item.danger ? "danger" : "",
        onclick: () => {
          closeMenu();
          item.onClick?.();
        },
      },
      item.icon ? icon(item.icon) : null,
      h("span", {}, item.label),
      item.shortcut ? h("span", { class: "hint", style: { marginLeft: "auto" } }, item.shortcut) : null,
    );
    if (item.disabled) {
      button.disabled = true;
      button.style.opacity = "0.4";
    }
    menu.append(button);
  }

  host.append(menu);
  const rect = menu.getBoundingClientRect();
  const left = Math.min(x, window.innerWidth - rect.width - 10);
  const top = Math.min(y, window.innerHeight - rect.height - 10);
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${Math.max(8, top)}px`;
  current = menu;

  const dismiss = (event) => {
    if (menu.contains(event.target)) return;
    closeMenu();
    window.removeEventListener("pointerdown", dismiss, true);
    window.removeEventListener("keydown", onKey, true);
  };
  const onKey = (event) => {
    if (event.key === "Escape") {
      closeMenu();
      window.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("keydown", onKey, true);
    }
  };
  setTimeout(() => {
    window.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("keydown", onKey, true);
  }, 0);

  return menu;
}
