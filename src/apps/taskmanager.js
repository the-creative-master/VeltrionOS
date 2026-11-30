/**
 * Task Manager — windows as processes, plus live system counters.
 */
import { h, formatBytes } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { on } from "../core/store.js";
import * as fs from "../core/fs.js";

export function mount({ body, desktop }) {
  const stats = h("div", { class: "stat-grid" });
  const list = h("div", { class: "tm-list" });
  const frameNote = h("div", { class: "hint" });
  const startedAt = Date.now();

  body.append(
    h(
      "div",
      { class: "pad", style: { height: "100%", overflow: "auto" } },
      h(
        "div",
        { class: "row between", style: { marginBottom: "14px" } },
        h(
          "div",
          {},
          h("div", { class: "section-title" }, "Task Manager"),
          h("div", { class: "section-sub" }, "Windows, memory and storage — live."),
        ),
        h(
          "button",
          {
            class: "btn small danger",
            type: "button",
            onclick: () => {
              for (const win of desktop.wm.list()) win.close();
            },
          },
          icon("close"),
          "End all tasks",
        ),
      ),
      stats,
      h("div", { class: "tm-row head" }, h("span", {}, "Task"), h("span", {}, "State"), h("span", {}, "PID"), h("span", {}, "")),
      list,
      frameNote,
    ),
  );

  let frames = 0;
  let fps = 0;
  let lastFrame = performance.now();
  let raf;

  function loop(now) {
    frames++;
    if (now - lastFrame >= 500) {
      fps = Math.round((frames * 1000) / (now - lastFrame));
      frames = 0;
      lastFrame = now;
      paintStats();
    }
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  let usage = { total: 0, count: 0, label: "0 B" };
  fs.usage().then((result) => {
    usage = result;
    paintStats();
  });

  function paintStats() {
    const memory = performance.memory
      ? `${formatBytes(performance.memory.usedJSHeapSize)} / ${formatBytes(performance.memory.jsHeapSizeLimit)}`
      : "not exposed";
    const uptime = Math.floor((Date.now() - startedAt) / 1000);
    stats.replaceChildren(
      h("div", { class: "stat" }, h("div", { class: "k" }, "Windows"), h("div", { class: "v" }, String(desktop.wm.list().length))),
      h("div", { class: "stat" }, h("div", { class: "k" }, "Frame rate"), h("div", { class: "v" }, `${fps} fps`)),
      h("div", { class: "stat" }, h("div", { class: "k" }, "JS heap"), h("div", { class: "v", style: { fontSize: "13px" } }, memory)),
      h("div", { class: "stat" }, h("div", { class: "k" }, "Filesystem"), h("div", { class: "v" }, usage.label)),
      h("div", { class: "stat" }, h("div", { class: "k" }, "Uptime"), h("div", { class: "v" }, `${Math.floor(uptime / 60)}m ${uptime % 60}s`)),
    );
    frameNote.textContent = performance.memory
      ? "Heap numbers come from performance.memory (Chromium only)."
      : "This browser does not expose per-page heap numbers.";
  }

  function renderList() {
    const windows = desktop.wm.list();
    if (!windows.length) {
      list.replaceChildren(h("div", { class: "empty-state", style: { padding: "26px" } }, icon("taskmanager"), h("div", {}, "No windows are open")));
      return;
    }
    list.replaceChildren(
      ...windows.map((win, index) =>
        h(
          "div",
          { class: "tm-row" },
          h(
            "span",
            { class: "tm-name" },
            h("span", { class: "app-icon", style: { "--app-color": win.color || "var(--accent)", width: "22px", height: "22px", borderRadius: "7px" } }, icon(win.icon || "cube")),
            h("span", {}, win.title),
          ),
          h("span", { class: "num" }, win.minimized ? "minimised" : win.el.classList.contains("is-active") ? "focused" : "background"),
          h("span", { class: "num" }, String(index + 1)),
          h(
            "button",
            {
              class: "icon-btn",
              type: "button",
              title: "End task",
              onclick: () => {
                win.close();
              },
            },
            icon("close"),
          ),
        ),
      ),
    );
  }

  paintStats();
  renderList();
  const off = on("windows", renderList);
  const timer = setInterval(() => {
    renderList();
    paintStats();
  }, 1500);

  return () => {
    cancelAnimationFrame(raf);
    clearInterval(timer);
    off();
  };
}
