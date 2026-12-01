/**
 * Date panel: the calendar and notification centre that opens from the clock.
 * Separate from quick settings, the way a real shelf splits the two.
 */
import { h, clear } from "../core/dom.js";
import { icon } from "../core/icons.js";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function createDatePanel(desktop) {
  let panel = null;
  let month = new Date();
  let offHistory = null;

  function open() {
    if (panel) return;
    month = new Date();
    panel = h("div", { class: "datepanel", role: "dialog", "aria-label": "Calendar and notifications" });
    document.body.append(panel);
    paint();

    offHistory = desktop.toasts.onHistory(() => paint());

    setTimeout(() => {
      const dismiss = (event) => {
        if (panel?.contains(event.target)) return;
        if (event.target.closest?.(".shelf-clock")) return;
        close();
        window.removeEventListener("pointerdown", dismiss, true);
      };
      window.addEventListener("pointerdown", dismiss, true);
    }, 0);
  }

  function close() {
    offHistory?.();
    offHistory = null;
    panel?.remove();
    panel = null;
  }

  function monthGrid(view) {
    const year = view.getFullYear();
    const index = view.getMonth();
    const first = new Date(year, index, 1);
    /* Weeks start on Monday. */
    const offset = (first.getDay() + 6) % 7;
    const days = new Date(year, index + 1, 0).getDate();
    const previousDays = new Date(year, index, 0).getDate();

    const cells = [];
    for (let i = 0; i < offset; i++) {
      cells.push(h("span", { class: "dp-day is-muted" }, String(previousDays - offset + i + 1)));
    }
    const today = new Date();
    for (let day = 1; day <= days; day++) {
      const isToday =
        today.getDate() === day && today.getMonth() === index && today.getFullYear() === year;
      cells.push(h("span", { class: `dp-day${isToday ? " is-today" : ""}` }, String(day)));
    }
    while (cells.length % 7 !== 0) cells.push(h("span", { class: "dp-day is-muted" }, ""));
    return cells;
  }

  function paint() {
    if (!panel) return;
    const now = new Date();
    const label = month.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const history = desktop.toasts.history?.() || [];

    const head = h(
      "div",
      { class: "dp-head" },
      h("div", { class: "dp-title" }, label),
      h(
        "div",
        { class: "dp-nav" },
        h("button", { class: "dp-nav-btn", type: "button", "aria-label": "Previous month", onclick: () => shiftMonth(-1) }, icon("back")),
        h("button", { class: "dp-nav-btn", type: "button", "aria-label": "Next month", onclick: () => shiftMonth(1) }, icon("forward")),
      ),
    );

    const grid = h(
      "div",
      { class: "dp-grid" },
      ...WEEKDAYS.map((day) => h("span", { class: "dp-weekday" }, day)),
      ...monthGrid(month),
    );

    const entries = history.length
      ? history.slice(0, 8).map((item) =>
          h(
            "div",
            { class: "dp-item" },
            h("span", { class: `dp-item-icon ${item.kind || "info"}` }, icon(item.iconName || "info")),
            h(
              "div",
              { class: "dp-item-body" },
              h("div", { class: "dp-item-title" }, item.title),
              item.text ? h("div", { class: "dp-item-text" }, item.text) : null,
              h(
                "div",
                { class: "dp-item-time" },
                new Date(item.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
              ),
            ),
            h(
              "button",
              {
                class: "dp-item-close",
                type: "button",
                "aria-label": "Dismiss",
                onclick: () => {
                  desktop.toasts.dismissHistory?.(item.id);
                  paint();
                },
              },
              icon("close"),
            ),
          ),
        )
      : [h("div", { class: "dp-empty" }, "No notifications")];

    const list = h("div", { class: "dp-list" }, ...entries);

    const foot = h(
      "div",
      { class: "dp-foot" },
      h("span", { class: "dp-today" }, now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })),
      history.length
        ? h(
            "button",
            {
              class: "dp-clear",
              type: "button",
              onclick: () => {
                desktop.toasts.clearHistory?.();
                paint();
              },
            },
            "Clear all",
          )
        : null,
    );

    clear(panel);
    panel.append(
      head,
      grid,
      h("div", { class: "dp-section" }, h("span", {}, "Notifications"), history.length ? h("b", {}, String(history.length)) : null),
      list,
      foot,
    );
  }

  function shiftMonth(delta) {
    month = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    paint();
  }

  return { open, close, toggle: () => (panel ? close() : open()), isOpen: () => Boolean(panel) };
}
