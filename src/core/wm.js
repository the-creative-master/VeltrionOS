/**
 * Veltrion OS — window manager.
 *
 * Drag, resize, snap, focus stacking, minimise/restore and maximise, all with
 * pointer events (so trackpads, pens and touch behave) and a geometry model
 * that keeps windows on screen.
 */
import { h } from "./dom.js";
import { icon } from "./icons.js";
import { emit } from "./store.js";

const SNAP_EDGE = 18;
const TASKBAR_SPACE = 64;

export function createWindowManager(layer, taskbarLayer) {
  const windows = new Map();
  let zCounter = 10;
  let cascade = 0;
  let activeId = null;
  /* Virtual desks: each window belongs to one, and only the active desk's
     windows are on screen. */
  const desks = { count: 1, active: 0 };

  const snapGhost = h("div", { class: "snap-ghost", "aria-hidden": "true" });
  taskbarLayer.append(snapGhost);

  function snapshot() {
    return [...windows.values()].map((win) => ({
      id: win.id,
      key: win.key,
      title: win.title,
      icon: win.icon,
      glyph: win.glyph,
      color: win.color,
      minimized: win.minimized,
      maximized: win.maximized,
      geometry: { ...win.geometry },
      desk: win.desk,
      offDesk: win.desk !== desks.active,
      active: win.id === activeId,
    }));
  }

  function broadcast() {
    emit("windows", snapshot());
  }

  const isCompact = () => {
    if (typeof window.matchMedia === "function") return window.matchMedia("(max-width: 900px)").matches;
    return window.innerWidth <= 900;
  };

  function bounds() {
    return {
      width: layer.clientWidth || window.innerWidth,
      height: (layer.clientHeight || window.innerHeight) - TASKBAR_SPACE,
    };
  }

  function deskInfo() {
    return { count: desks.count, active: desks.active };
  }

  function topWindowOnDesk(index) {
    return [...windows.values()]
      .filter((win) => win.desk === index && !win.minimized)
      .sort((a, b) => Number(b.el.style.zIndex) - Number(a.el.style.zIndex))[0];
  }

  function paintDesks() {
    for (const win of windows.values()) {
      const off = win.desk !== desks.active;
      win.el.classList.toggle("is-offdesk", off);
      win.el.setAttribute("aria-hidden", off ? "true" : "false");
    }
    emit("desks", deskInfo());
  }

  function setDesk(index) {
    const next = Math.max(0, Math.min(desks.count - 1, index));
    if (next === desks.active) return desks.active;
    desks.active = next;
    if (activeId && windows.get(activeId)?.desk !== next) activeId = null;
    paintDesks();
    const top = topWindowOnDesk(next);
    if (top) focus(top.id);
    else broadcast();
    return desks.active;
  }

  function addDesk() {
    if (desks.count >= 6) return desks.count;
    desks.count += 1;
    emit("desks", deskInfo());
    return desks.count;
  }

  function removeDesk(index) {
    if (desks.count <= 1) return desks.count;
    const target = index ?? desks.active;
    for (const win of windows.values()) {
      if (win.desk === target) win.desk = Math.max(0, target - 1);
      else if (win.desk > target) win.desk -= 1;
    }
    desks.count -= 1;
    desks.active = Math.min(desks.active, desks.count - 1);
    paintDesks();
    broadcast();
    return desks.count;
  }

  function moveToDesk(id, index) {
    const win = windows.get(id);
    if (!win) return;
    const target = Math.max(0, Math.min(desks.count - 1, index));
    win.desk = target;
    paintDesks();
    if (target !== desks.active) {
      if (activeId === id) {
        activeId = null;
        const top = topWindowOnDesk(desks.active);
        if (top) focus(top.id);
      }
    }
    broadcast();
  }

  /** Pinned windows float above every unpinned one, whatever the focus order. */
  function raisePinned() {
    for (const win of windows.values()) {
      if (win.pinned && !win.minimized) win.el.style.zIndex = ++zCounter;
    }
  }

  function setPinned(id, pinned) {
    const win = windows.get(id);
    if (!win) return null;
    win.pinned = Boolean(pinned);
    win.el.classList.toggle("is-pinned", win.pinned);
    win.el.querySelector("[data-act='pin']")?.classList.toggle("is-on", win.pinned);
    if (win.pinned) {
      win.el.style.zIndex = ++zCounter;
    } else {
      raisePinned();
    }
    broadcast();
    return win.pinned;
  }

  function togglePin(id = activeId) {
    const win = windows.get(id);
    if (!win) return null;
    return setPinned(win.id, !win.pinned);
  }

  function focus(id) {
    const win = windows.get(id);
    if (!win) return;
    if (win.desk !== desks.active) setDesk(win.desk);
    if (win.minimized) restore(id);
    if (activeId === id && !win.minimized) {
      win.el.style.zIndex = ++zCounter;
      return;
    }
    activeId = id;
    win.el.style.zIndex = ++zCounter;
    for (const other of windows.values()) other.el.classList.toggle("is-active", other.id === id);
    raisePinned();
    broadcast();
  }

  function close(id) {
    const win = windows.get(id);
    if (!win) return;
    win.closing = true;
    try {
      win.cleanup?.();
    } catch (error) {
      console.error("Veltrion: window cleanup failed", error);
    }
    windows.delete(id);
    win.el.classList.add("is-closing");
    setTimeout(() => win.el.remove(), 170);
    if (activeId === id) {
      activeId = null;
      const next = [...windows.values()].filter((w) => !w.minimized).sort((a, b) => Number(b.el.style.zIndex) - Number(a.el.style.zIndex))[0];
      if (next) focus(next.id);
    }
    broadcast();
    emit("window-closed", { id, key: win.key });
  }

  function minimize(id) {
    const win = windows.get(id);
    if (!win) return;
    win.minimized = true;
    win.el.classList.add("is-minimized");
    win.el.style.pointerEvents = "none";
    if (activeId === id) activeId = null;
    broadcast();
  }

  function restore(id) {
    const win = windows.get(id);
    if (!win) return;
    win.minimized = false;
    win.el.classList.remove("is-minimized");
    win.el.style.pointerEvents = "";
    focus(id);
  }

  function applyGeometry(win, geo) {
    const { el } = win;
    el.style.left = `${Math.round(geo.x)}px`;
    el.style.top = `${Math.round(geo.y)}px`;
    el.style.width = `${Math.round(geo.width)}px`;
    el.style.height = `${Math.round(geo.height)}px`;
    win.geometry = { ...geo };
    win.onGeometry?.(win.geometry);
  }

  function maximize(id) {
    const win = windows.get(id);
    if (!win) return;
    if (win.maximized) {
      win.maximized = false;
      win.el.classList.remove("is-max");
      applyGeometry(win, win.restoreGeometry || win.geometry);
      win.el.querySelector("[data-act='max']")?.replaceChildren(icon("maximize"));
      return;
    }
    win.restoreGeometry = { ...win.geometry };
    win.maximized = true;
    win.el.classList.add("is-max");
    const { width, height } = bounds();
    applyGeometry(win, { x: 0, y: 0, width, height });
    win.el.querySelector("[data-act='max']")?.replaceChildren(icon("restore"));
  }

  function snapZones() {
    const { width, height } = bounds();
    const halfW = Math.round(width / 2);
    const halfH = Math.round(height / 2);
    return {
      left: { x: 0, y: 0, width: halfW, height },
      right: { x: halfW, y: 0, width: width - halfW, height },
      top: { x: 0, y: 0, width, height: halfH },
      bottom: { x: 0, y: halfH, width, height: height - halfH },
    };
  }

  /** Tile a window into a half of the desktop (Win-style keyboard snapping). */
  function snap(id, zone) {
    const win = windows.get(id);
    if (!win || isCompact()) return null;
    if (win.minimized) restore(id);
    if (zone === "maximize") {
      if (!win.maximized) maximize(id);
      return zone;
    }
    if (zone === "restore") {
      if (win.maximized) maximize(id);
      return zone;
    }
    const geo = snapZones()[zone];
    if (!geo) return null;
    if (!win.maximized) win.restoreGeometry = { ...win.geometry };
    else {
      win.maximized = false;
      win.el.classList.remove("is-max");
      win.el.querySelector("[data-act='max']")?.replaceChildren(icon("maximize"));
    }
    win.el.classList.add("is-snapped");
    applyGeometry(win, geo);
    focus(id);
    return zone;
  }

  function open(options) {
    const {
      key = `win-${Math.random().toString(36).slice(2, 7)}`,
      title = "Window",
      icon: iconName = "cube",
      glyph,
      color,
      width = 860,
      height = 580,
      minWidth = 360,
      minHeight = 260,
      resizable = true,
      geometry: saved = null,
      minimized: startMinimized = false,
      onClose,
    } = options;

    const view = bounds();
    const compact = isCompact();
    const w = compact ? view.width : Math.min(saved?.width || width, view.width - 40);
    const hgt = compact ? view.height : Math.min(saved?.height || height, view.height - 24);
    const offset = compact ? 0 : (cascade++ % 6) * 26;
    const x = compact
      ? 0
      : saved
        ? Math.max(8, Math.min(Math.round(saved.x), Math.max(0, view.width - 160)))
        : Math.max(16, Math.round((view.width - w) / 2) + offset - 60);
    const y = compact
      ? 0
      : saved
        ? Math.max(8, Math.min(Math.round(saved.y), Math.max(0, view.height - 120)))
        : Math.max(12, Math.round((view.height - hgt) / 2) + offset - 60);

    const instanceId = `${key}::${Date.now().toString(36)}`;

    const titleEl = h("span", { class: "win-title-text" }, title);
    const iconEl = h(
      "span",
      { class: "win-icon", style: color ? { "--app-color": color } : {} },
      glyph ? h("span", { class: "win-glyph" }, glyph) : icon(iconName),
    );

    const btnMin = h("button", { class: "win-btn", "data-act": "min", title: "Minimise", "aria-label": "Minimise" }, icon("minimize"));
    const btnMax = h(
      "button",
      { class: "win-btn", "data-act": "max", title: "Maximise", "aria-label": "Maximise" },
      icon(resizable ? "maximize" : "maximize"),
    );
    const btnPin = h(
      "button",
      { class: "win-btn pin", "data-act": "pin", title: "Keep on top", "aria-label": "Keep on top" },
      icon("pin"),
    );
    const btnClose = h("button", { class: "win-btn close", "data-act": "close", title: "Close", "aria-label": "Close" }, icon("close"));

    const header = h(
      "header",
      { class: "titlebar" },
      h("div", { class: "win-title" }, iconEl, titleEl),
      h("div", { class: "win-actions" }, btnPin, btnMin, resizable && !compact ? btnMax : null, btnClose),
    );

    const body = h("div", { class: "window-body" });
    const el = h(
      "section",
      {
        class: compact ? "window is-max is-compact" : "window",
        role: "dialog",
        "aria-label": title,
        tabindex: "-1",
        style: { width: `${w}px`, height: `${hgt}px`, left: `${x}px`, top: `${y}px` },
      },
      header,
      body,
    );

    const win = {
      id: instanceId,
      key,
      title,
      icon: iconName,
      glyph,
      color,
      el,
      body,
      geometry: { x, y, width: w, height: hgt },
      minWidth,
      minHeight,
      resizable,
      minimized: false,
      desk: desks.active,
      onGeometry: null,
      maximized: compact,
      compact,
      cleanup: null,
      setTitle(next) {
        titleEl.textContent = next;
        win.title = next;
        broadcast();
      },
      close: () => close(instanceId),
      focus: () => focus(instanceId),
      minimize: () => minimize(instanceId),
      maximize: () => maximize(instanceId),
      setGeometry: (rect) => applyGeometry(win, rect),
      onClose,
    };

    windows.set(instanceId, win);
    layer.append(el);
    paintDesks();

    /* --- focus ------------------------------------------------------- */
    el.addEventListener("pointerdown", () => focus(instanceId), { capture: true });

    /* --- controls ---------------------------------------------------- */
    btnMin.addEventListener("click", (event) => {
      event.stopPropagation();
      minimize(instanceId);
    });
    btnClose.addEventListener("click", (event) => {
      event.stopPropagation();
      onClose?.();
      close(instanceId);
    });
    btnMax.addEventListener("click", (event) => {
      event.stopPropagation();
      maximize(instanceId);
    });
    btnPin.addEventListener("click", (event) => {
      event.stopPropagation();
      setPinned(instanceId, !win.pinned);
    });

    /* --- dragging ---------------------------------------------------- */
    let drag = null;
    header.addEventListener("pointerdown", (event) => {
      if (win.compact) return;
      if (event.button !== 0) return;
      if (event.target.closest(".win-btn, .titlebar-extra")) return;
      drag = {
        startX: event.clientX,
        startY: event.clientY,
        origin: { ...win.geometry },
        snap: null,
        wasMax: win.maximized,
      };
      header.setPointerCapture(event.pointerId);
      el.classList.add("is-dragging");
    });

    header.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      const view = bounds();

      if (drag.wasMax && Math.hypot(dx, dy) > 6) {
        maximize(instanceId); // un-maximise on drag
        drag.wasMax = false;
        drag.origin = { ...win.geometry };
      }

      if (win.maximized) return;

      if (drag.origin.y + dy < SNAP_EDGE) {
        drag.snap = "max";
        showGhost({ x: 0, y: 0, width: view.width, height: view.height });
      } else if (event.clientX < SNAP_EDGE * 3) {
        drag.snap = "left";
        showGhost({ x: 0, y: 0, width: view.width / 2, height: view.height });
      } else if (event.clientX > view.width - SNAP_EDGE * 3) {
        drag.snap = "right";
        showGhost({ x: view.width / 2, y: 0, width: view.width / 2, height: view.height });
      } else {
        drag.snap = null;
        hideGhost();
      }

      const nextX = Math.min(Math.max(-win.geometry.width + 90, drag.origin.x + dx), view.width - 90);
      const nextY = Math.min(Math.max(0, drag.origin.y + dy), view.height - 40);
      win.el.style.left = `${Math.round(nextX)}px`;
      win.el.style.top = `${Math.round(nextY)}px`;
      win.geometry.x = nextX;
      win.geometry.y = nextY;
    });

    const endDrag = () => {
      if (!drag) return;
      el.classList.remove("is-dragging");
      if (drag.snap) {
        const view = bounds();
        if (drag.snap === "max") maximize(instanceId);
        else if (drag.snap === "left" || drag.snap === "right") {
          win.restoreGeometry = { ...win.geometry };
          applyGeometry(win, {
            x: drag.snap === "left" ? 0 : view.width / 2,
            y: 0,
            width: view.width / 2,
            height: view.height,
          });
        }
      }
      hideGhost();
      drag = null;
    };
    header.addEventListener("pointerup", endDrag);
    header.addEventListener("pointercancel", endDrag);
    header.addEventListener("dblclick", (event) => {
      if (event.target.closest(".win-btn")) return;
      if (resizable) maximize(instanceId);
    });

    /* --- resizing ---------------------------------------------------- */
    if (resizable) {
      for (const dir of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) {
        const handle = h("div", { class: `resize-handle dir-${dir}`, "data-dir": dir });
        el.append(handle);
        handle.addEventListener("pointerdown", (event) => {
          if (event.button !== 0 || win.compact) return;
          event.stopPropagation();
          event.preventDefault();
          const start = {
            x: event.clientX,
            y: event.clientY,
            geo: { ...win.geometry },
          };
          handle.setPointerCapture(event.pointerId);
          const view = bounds();

          const move = (moveEvent) => {
            const dx = moveEvent.clientX - start.x;
            const dy = moveEvent.clientY - start.y;
            let { x: gx, y: gy, width: gw, height: gh } = start.geo;
            if (dir.includes("e")) gw = start.geo.width + dx;
            if (dir.includes("s")) gh = start.geo.height + dy;
            if (dir.includes("w")) {
              gw = start.geo.width - dx;
              gx = start.geo.x + dx;
            }
            if (dir.includes("n")) {
              gh = start.geo.height - dy;
              gy = start.geo.y + dy;
            }
            if (gw < win.minWidth) {
              if (dir.includes("w")) gx -= win.minWidth - gw;
              gw = win.minWidth;
            }
            if (gh < win.minHeight) {
              if (dir.includes("n")) gy -= win.minHeight - gh;
              gh = win.minHeight;
            }
            if (gx < 0) {
              gw += gx;
              gx = 0;
            }
            if (gy < 0) {
              gh += gy;
              gy = 0;
            }
            gw = Math.min(gw, view.width - gx);
            gh = Math.min(gh, view.height - gy);
            applyGeometry(win, { x: gx, y: gy, width: gw, height: gh });
          };

          const up = () => {
            handle.removeEventListener("pointermove", move);
            handle.removeEventListener("pointerup", up);
            el.classList.remove("is-resizing");
          };
          handle.addEventListener("pointermove", move);
          handle.addEventListener("pointerup", up);
          el.classList.add("is-resizing");
        });
      }
    }

    /* --- enter animation --------------------------------------------- */
    requestAnimationFrame(() => el.classList.add("is-open"));
    focus(instanceId);
    broadcast();

    /* Restored in the background: focus() has already had its say. */
    if (startMinimized) minimize(instanceId);

    return win;
  }

  /* --- responsive re-layout ------------------------------------------- */
  let wasCompact = isCompact();

  function relayout() {
    const compact = isCompact();
    const view = bounds();

    for (const win of windows.values()) {
      if (compact) {
        if (!win.compact) {
          win.desktopGeometry = { ...win.geometry };
          win.compact = true;
        }
        win.maximized = true;
        win.el.classList.add("is-max", "is-compact");
        applyGeometry(win, { x: 0, y: 0, width: view.width, height: view.height });
        win.el.querySelector("[data-act='max']")?.remove();
      } else {
        if (win.compact) {
          win.compact = false;
          win.maximized = false;
          win.el.classList.remove("is-max", "is-compact");
          const restore = win.desktopGeometry || {
            x: 24,
            y: 24,
            width: Math.min(win.geometry.width || 860, view.width - 48),
            height: Math.min(win.geometry.height || 580, view.height - 48),
          };
          applyGeometry(win, {
            x: Math.max(0, Math.min(restore.x, view.width - 200)),
            y: Math.max(0, Math.min(restore.y, view.height - 120)),
            width: Math.min(restore.width, view.width - 16),
            height: Math.min(restore.height, view.height - 16),
          });
        } else if (win.maximized) {
          applyGeometry(win, { x: 0, y: 0, width: view.width, height: view.height });
        } else {
          const geo = win.geometry;
          applyGeometry(win, {
            x: Math.max(0, Math.min(geo.x, Math.max(0, view.width - 180))),
            y: Math.max(0, Math.min(geo.y, Math.max(0, view.height - 90))),
            width: Math.min(geo.width, view.width - 8),
            height: Math.min(geo.height, view.height - 8),
          });
        }
      }
    }

    wasCompact = compact;
  }

  window.addEventListener("resize", relayout);

  function showGhost(rect) {
    snapGhost.style.cssText = `left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px;opacity:1`;
  }
  function hideGhost() {
    snapGhost.style.opacity = "0";
  }

  function minimizeAll(exceptId) {
    for (const win of windows.values()) {
      if (win.id !== exceptId && !win.minimized) minimize(win.id);
    }
  }

  function activeWindow() {
    return activeId ? windows.get(activeId) : null;
  }

  return {
    open,
    relayout,
    close,
    setDesk,
    addDesk,
    removeDesk,
    moveToDesk,
    deskInfo,
    paintDesks,
    focus,
    minimize,
    restore,
    maximize,
    minimizeAll,
    snap,
    setPinned,
    togglePin,
    activeWindow,
    list: () => [...windows.values()],
    snapshot,
    find: (predicate) => [...windows.values()].find(predicate),
  };
}
