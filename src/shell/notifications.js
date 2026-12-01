/**
 * Toast notifications. Small, stackable, self-dismissing.
 */
import { h } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { getSettings } from "../core/store.js";

export function createToasts(host) {
  const root = h("div", { class: "toasts", role: "status", "aria-live": "polite" });
  host.append(root);

  function push({ title, text = "", kind = "info", iconName = "info", duration = 4200, actions = [] } = {}) {
    /* Do not disturb silences passive toasts but never errors. */
    if (kind !== "error" && getSettings().dnd) return { dismiss() {} };
    const toast = h(
      "div",
      { class: `toast ${kind}` },
      h("div", { class: "toast-icon" }, icon(iconName || "info")),
      h(
        "div",
        { class: "toast-body" },
        h("div", { class: "toast-title" }, title),
        text ? h("div", { class: "toast-text" }, text) : null,
        actions.length
          ? h(
              "div",
              { class: "row", style: { gap: "8px", marginTop: "8px" } },
              actions.map((action) =>
                h(
                  "button",
                  {
                    class: "btn small",
                    type: "button",
                    onclick: () => {
                      action.onClick?.();
                      dismiss();
                    },
                  },
                  action.label,
                ),
              ),
            )
          : null,
      ),
      h(
        "button",
        { class: "toast-close", type: "button", "aria-label": "Dismiss", onclick: () => dismiss() },
        icon("close"),
      ),
    );

    let timer = null;
    const dismiss = () => {
      clearTimeout(timer);
      toast.classList.add("leaving");
      setTimeout(() => toast.remove(), 260);
    };
    if (duration > 0) timer = setTimeout(dismiss, duration);

    root.append(toast);
    while (root.childElementCount > 4) root.firstElementChild.remove();

    return { dismiss };
  }

  return {
    info: (title, text, extra = {}) => push({ title, text, kind: "info", iconName: "info", ...extra }),
    success: (title, text, extra = {}) => push({ title, text, kind: "success", iconName: "check", ...extra }),
    error: (title, text, extra = {}) => push({ title, text, kind: "error", iconName: "info", duration: 6500, ...extra }),
    warn: (title, text, extra = {}) => push({ title, text, kind: "warn", iconName: "info", ...extra }),
    push,
  };
}
