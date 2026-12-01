/**
 * Files — the virtual filesystem browser.
 */
import { h, formatBytes, relativeTime } from "../core/dom.js";
import { icon } from "../core/icons.js";
import * as fs from "../core/fs.js";
import { getAccount, on } from "../core/store.js";
import { showMenu } from "../shell/menu.js";

const ICON_BY_EXT = {
  html: "browser",
  htm: "browser",
  js: "studio",
  mjs: "studio",
  css: "studio",
  json: "file",
  py: "python",
  lua: "file",
  luau: "file",
  md: "notes",
  txt: "file",
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  svg: "image",
};

export async function mount({ body, desktop, args }) {
  const account = getAccount();
  const home = `/home/${account?.username || "user"}`;
  let path = args?.path ? fs.normalize(args.path) : home;
  let records = [];
  let filter = "";
  let selected = null;
  let history = [path];

  const breadcrumb = h("div", { class: "files-breadcrumb" });
  const grid = h("div", { class: "files-grid" });
  const statusLeft = h("span", {});

  const backBtn = h("button", { class: "icon-btn", type: "button", title: "Back", onclick: () => goBack() }, icon("back"));
  const upBtn = h("button", { class: "icon-btn", type: "button", title: "Parent folder", onclick: () => navigate(fs.parentOf(path) || "/") }, icon("upload"));

  const searchInput = h("input", {
    class: "input",
    placeholder: "Filter…",
    style: { width: "150px", minHeight: "30px", height: "30px", padding: "0 10px", fontSize: "12px" },
    oninput: (event) => {
      filter = event.target.value.toLowerCase();
      render();
    },
  });

  const toolbar = h(
    "div",
    { class: "app-toolbar" },
    backBtn,
    upBtn,
    breadcrumb,
    searchInput,
    h("button", { class: "icon-btn", type: "button", title: "New folder", onclick: () => createFolder() }, icon("folderPlus")),
    h("button", { class: "icon-btn", type: "button", title: "New file", onclick: () => createFile() }, icon("plus")),
    h("button", { class: "icon-btn", type: "button", title: "Upload from this device", onclick: () => pickFiles() }, icon("upload")),
    h("button", { class: "icon-btn", type: "button", title: "Refresh", onclick: () => load() }, icon("refresh")),
  );

  const side = h("div", { class: "sidebar" });
  const status = h("div", { class: "app-status" }, statusLeft);
  const main = h("div", { class: "files-main" }, toolbar, grid, status);
  body.append(h("div", { class: "app-pane" }, side, main));

  const fileInput = h("input", { type: "file", multiple: true, style: { display: "none" } });
  body.append(fileInput);
  fileInput.addEventListener("change", async () => {
    for (const file of fileInput.files) {
      await fs.writeFile(fs.joinPath(path, file.name), file, { mime: file.type || undefined });
    }
    fileInput.value = "";
    desktop.toasts.success("Uploaded", `${fileInput.files?.length || ""} file(s) added`);
    load();
  });

  function pickFiles() {
    fileInput.click();
  }

  function renderSidebar() {
    const places = [
      { label: "Home", path: home, icon: "home" },
      { label: "Documents", path: `${home}/Documents`, icon: "notes" },
      { label: "Downloads", path: `${home}/Downloads`, icon: "download" },
      { label: "Pictures", path: `${home}/Pictures`, icon: "image" },
      { label: "Projects", path: `${home}/Projects`, icon: "studio" },
      { label: "Applications", path: "/apps", icon: "marketplace" },
      { label: "System", path: "/system", icon: "shield" },
      { label: "Root", path: "/", icon: "layers" },
    ];
    side.replaceChildren(
      h("div", { class: "sidebar-label" }, "Places"),
      ...places.map((place) =>
        h(
          "button",
          {
            class: `sidebar-item${path === place.path ? " active" : ""}`,
            type: "button",
            onclick: () => navigate(place.path),
          },
          icon(place.icon),
          place.label,
        ),
      ),
    );
  }

  function renderBreadcrumb() {
    const parts = path.split("/").filter(Boolean);
    const nodes = [
      h("button", { class: "crumb", type: "button", onclick: () => navigate("/") }, "veltrion"),
    ];
    let accumulated = "";
    parts.forEach((part, index) => {
      accumulated += `/${part}`;
      const target = accumulated;
      nodes.push(h("span", { class: "crumb-sep" }, "/"));
      nodes.push(
        h(
          "button",
          {
            class: `crumb${index === parts.length - 1 ? " current" : ""}`,
            type: "button",
            onclick: () => navigate(target),
          },
          part,
        ),
      );
    });
    breadcrumb.replaceChildren(...nodes);
  }

  function tileFor(record) {
    const ext = fs.extensionOf(record.path);
    const isDir = record.type === "dir";
    const iconName = isDir ? "files" : ICON_BY_EXT[ext] || "file";
    const tile = h(
      "div",
      {
        class: `file-tile type-${record.type}${selected === record.path ? " selected" : ""}`,
        tabindex: "0",
        onclick: () => {
          selected = record.path;
          render();
        },
        ondblclick: () => open(record),
        onkeydown: (event) => {
          if (event.key === "Enter") open(record);
          if (event.key === "Delete") removeEntry(record);
        },
        oncontextmenu: (event) => {
          event.preventDefault();
          selected = record.path;
          render();
          showMenu(event.clientX, event.clientY, [
            { label: "Open", icon: isDir ? "files" : "external", onClick: () => open(record) },
            { label: "Rename", icon: "editor", onClick: () => renameEntry(record) },
            { label: "Duplicate", icon: "copy", onClick: () => duplicate(record) },
            { label: "Download", icon: "download", onClick: () => download(record) },
            { separator: true },
            { label: "Delete", icon: "trash", danger: true, onClick: () => removeEntry(record) },
          ]);
        },
      },
      h("span", { class: "file-icon" }, icon(iconName)),
      h("span", { class: "name" }, record.name),
      !isDir ? h("span", { class: "size" }, formatBytes(record.size)) : h("span", { class: "size" }, "folder"),
    );
    return tile;
  }

  function render() {
    renderBreadcrumb();
    renderSidebar();
    const visible = records.filter((record) => !filter || record.name.toLowerCase().includes(filter));
    if (!visible.length) {
      grid.replaceChildren(
        h(
          "div",
          { class: "empty-state", style: { gridColumn: "1 / -1" } },
          icon("files"),
          h("div", {}, filter ? "Nothing matches that filter" : "This folder is empty"),
          h(
            "button",
            { class: "btn small", type: "button", onclick: () => createFile() },
            "Create a file",
          ),
        ),
      );
    } else {
      grid.replaceChildren(...visible.map(tileFor));
    }
    statusLeft.textContent = `${visible.length} item${visible.length === 1 ? "" : "s"} · ${path}`;
  }

  async function load() {
    try {
      records = await fs.list(path);
    } catch (error) {
      records = [];
      desktop.toasts.error("Cannot read folder", String(error.message || error));
    }
    render();
  }

  async function navigate(next) {
    const norm = fs.normalize(next);
    const record = await fs.stat(norm);
    if (!record) {
      desktop.toasts.warn("No such folder", norm);
      return;
    }
    if (record.type !== "dir") return open(record);
    path = norm;
    history.push(norm);
    selected = null;
    filter = "";
    searchInput.value = "";
    await load();
  }

  function goBack() {
    history.pop();
    const previous = history.pop();
    navigate(previous || home);
  }

  async function open(record) {
    if (record.type === "dir") return navigate(record.path);
    desktop.openPath(record.path);
  }

  function defaultName(kind) {
    const base = kind === "dir" ? "New Folder" : "untitled.txt";
    let candidate = base;
    let index = 2;
    const names = new Set(records.map((record) => record.name));
    while (names.has(candidate)) {
      candidate = kind === "dir" ? `New Folder ${index}` : `untitled ${index}.txt`;
      index++;
    }
    return candidate;
  }

  async function createFolder() {
    const name = defaultName("dir");
    await fs.mkdir(fs.joinPath(path, name));
    await load();
    const created = records.find((record) => record.name === name);
    if (created) renameEntry(created);
  }

  async function createFile() {
    const name = defaultName("file");
    await fs.writeFile(fs.joinPath(path, name), "");
    await load();
    const created = records.find((record) => record.name === name);
    if (created) open(created);
  }

  function promptInline(title, value, onSubmit) {
    const input = h("input", { class: "input", value });
    const modal = h(
      "div",
      { class: "modal-backdrop" },
      h(
        "div",
        { class: "modal rim" },
        h("h3", {}, title),
        h("div", { style: { marginTop: "14px" } }, input),
        h(
          "div",
          { class: "modal-actions" },
          h("button", { class: "btn", type: "button", onclick: () => backdrop.remove() }, "Cancel"),
          h(
            "button",
            {
              class: "btn primary",
              type: "button",
              onclick: () => {
                onSubmit(input.value.trim());
                backdrop.remove();
              },
            },
            "OK",
          ),
        ),
      ),
    );
    const backdrop = h("div", { style: { position: "absolute", inset: "0", zIndex: "60" } }, modal);
    body.append(backdrop);
    setTimeout(() => {
      input.focus();
      const dot = input.value.lastIndexOf(".");
      input.setSelectionRange(0, dot > 0 ? dot : input.value.length);
    }, 40);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        onSubmit(input.value.trim());
        backdrop.remove();
      }
      if (event.key === "Escape") backdrop.remove();
    });
  }

  function renameEntry(record) {
    promptInline("Rename", record.name, async (name) => {
      if (!name || name === record.name) return;
      await fs.rename(record.path, fs.joinPath(path, name));
      await load();
    });
  }

  async function duplicate(record) {
    const dot = record.name.lastIndexOf(".");
    const stem = dot > 0 ? record.name.slice(0, dot) : record.name;
    const ext = dot > 0 ? record.name.slice(dot) : "";
    let name = `${stem} copy${ext}`;
    let index = 2;
    const names = new Set(records.map((item) => item.name));
    while (names.has(name)) name = `${stem} copy ${index++}${ext}`;
    await fs.copy(record.path, fs.joinPath(path, name));
    await load();
  }

  async function removeEntry(record) {
    if (
      !window.confirm(`Delete “${record.name}”?${record.type === "dir" ? " Everything inside goes too." : ""}`)
    ) {
      return;
    }
    await fs.remove(record.path);
    await load();
    desktop.toasts.info("Deleted", record.name);
  }

  async function download(record) {
    if (record.type === "dir") return;
    const blob = await fs.readBlob(record.path);
    const url = URL.createObjectURL(blob);
    const link = h("a", { href: url, download: record.name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  /* drag & drop from the host OS */
  main.addEventListener("dragover", (event) => {
    event.preventDefault();
    main.style.outline = "2px dashed var(--accent-line)";
    main.style.outlineOffset = "-6px";
  });
  main.addEventListener("dragleave", () => {
    main.style.outline = "";
  });
  main.addEventListener("drop", async (event) => {
    event.preventDefault();
    main.style.outline = "";
    const items = [...(event.dataTransfer?.files || [])];
    if (!items.length) return;
    for (const file of items) await fs.writeFile(fs.joinPath(path, file.name), file, { mime: file.type || undefined });
    desktop.toasts.success("Added", `${items.length} file(s) copied into ${path}`);
    await load();
  });

  /* live refresh when the vfs changes elsewhere */
  const off = on("fs", () => load());

  await load();
  return () => off();
}
