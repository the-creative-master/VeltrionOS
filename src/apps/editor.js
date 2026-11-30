/**
 * Text Editor — plain text and code, with save, save-as and "run this file".
 */
import { h } from "../core/dom.js";
import { icon } from "../core/icons.js";
import * as fs from "../core/fs.js";
import { getAccount } from "../core/store.js";

export async function mount({ body, desktop, args, win }) {
  const username = getAccount()?.username || "user";
  const home = `/home/${username}`;
  let path = args?.path || null;
  let dirty = false;

  const gutter = h("div", { class: "editor-gutter" }, "1");
  const area = h("textarea", {
    class: "editor-area",
    spellcheck: "false",
    autocomplete: "off",
    placeholder: "Start typing…",
    oninput: () => {
      dirty = true;
      paintGutter();
      updateStatus();
    },
  });
  const status = h("div", { class: "app-status" });
  const nameLabel = h("span", { style: { fontSize: "12px", fontWeight: 550 } }, "Untitled");

  const saveBtn = h("button", { class: "btn small primary", type: "button", onclick: () => save() }, icon("download"), "Save");
  const saveAsBtn = h("button", { class: "btn small", type: "button", onclick: () => saveAs() }, "Save as");
  const openBtn = h("button", { class: "btn small", type: "button", onclick: () => openDialog() }, icon("files"), "Open");
  const runBtn = h(
    "button",
    { class: "btn small", type: "button", onclick: () => runFile() },
    icon("play"),
    "Run",
  );

  const toolbar = h(
    "div",
    { class: "app-toolbar" },
    h("span", { class: "win-icon", style: { color: "var(--warn)" } }, icon("editor")),
    nameLabel,
    h("div", { class: "spacer" }),
    openBtn,
    saveAsBtn,
    saveBtn,
    runBtn,
  );

  body.append(
    h("div", { class: "app-shell" }, toolbar, h("div", { class: "editor-wrap" }, gutter, area), status),
  );

  function paintGutter() {
    const lines = area.value.split("\n").length;
    if (gutter.childElementCount !== lines) {
      gutter.textContent = Array.from({ length: lines }, (_, index) => index + 1).join("\n");
    }
    gutter.scrollTop = area.scrollTop;
  }

  function updateStatus() {
    const lines = area.value.split("\n").length;
    const ext = path ? fs.extensionOf(path) : "txt";
    nameLabel.textContent = `${path ? fs.baseName(path) : "Untitled"}${dirty ? " •" : ""}`;
    const runnable = ["py", "lua", "luau", "js", "mjs", "md", "html", "htm"].includes(ext);
    runBtn.style.display = runnable ? "" : "none";
    status.replaceChildren(
      h("span", {}, path || "not saved yet"),
      h("span", { style: { marginLeft: "auto" } }, `${lines} lines · ${area.value.length} chars · ${ext || "txt"}`),
    );
    win.setTitle(`${path ? fs.baseName(path) : "Untitled"} — Text Editor`);
  }

  async function load(target) {
    try {
      area.value = await fs.readText(target);
      path = target;
      dirty = false;
      paintGutter();
      updateStatus();
    } catch (error) {
      desktop.toasts.error("Could not open file", error.message);
    }
  }

  async function save(target = path) {
    if (!target) return saveAs();
    await fs.writeFile(target, area.value, { mime: fs.mimeFor(target) });
    path = target;
    dirty = false;
    updateStatus();
    desktop.toasts.success("Saved", target);
  }

  async function saveAs() {
    const input = h("input", { class: "input", value: path || `${home}/Documents/untitled.txt` });
    const go = async () => {
      const target = fs.normalize(input.value);
      await save(target);
      backdrop.remove();
    };
    const modal = h(
      "div",
      { class: "modal rim" },
      h("h3", {}, "Save as"),
      h("p", {}, "Any path in the virtual filesystem."),
      h("div", { style: { marginTop: "14px" } }, input),
      h(
        "div",
        { class: "modal-actions" },
        h("button", { class: "btn", type: "button", onclick: () => backdrop.remove() }, "Cancel"),
        h("button", { class: "btn primary", type: "button", onclick: go }, "Save"),
      ),
    );
    const backdrop = h("div", { class: "modal-backdrop" }, modal);
    body.append(backdrop);
    setTimeout(() => input.select(), 60);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") go();
    });
  }

  async function openDialog() {
    const all = [];
    const walk = async (target, depth = 0) => {
      if (depth > 4) return;
      const records = await fs.list(target);
      for (const record of records) {
        if (record.type === "dir") {
          if (record.path !== "/apps") await walk(record.path, depth + 1);
        } else {
          all.push(record);
        }
      }
    };
    await walk("/");
    const list = h(
      "div",
      { class: "installed-list", style: { maxHeight: "320px", overflow: "auto", marginTop: "12px" } },
      ...all.slice(0, 120).map((record) =>
        h(
          "button",
          {
            class: "installed-item",
            type: "button",
            style: { textAlign: "left" },
            onclick: () => {
              load(record.path);
              backdrop.remove();
            },
          },
          h("span", { class: "app-icon", style: { "--app-color": "var(--accent-2)" } }, icon("file")),
          h("div", { class: "meta" }, h("b", {}, record.name), h("span", {}, record.path)),
        ),
      ),
    );
    const modal = h(
      "div",
      { class: "modal rim", style: { width: "min(620px, calc(100vw - 32px))" } },
      h("h3", {}, "Open a file"),
      h("p", {}, `${all.length} files in the virtual filesystem.`),
      list,
      h(
        "div",
        { class: "modal-actions" },
        h("button", { class: "btn", type: "button", onclick: () => backdrop.remove() }, "Cancel"),
      ),
    );
    const backdrop = h("div", { class: "modal-backdrop" }, modal);
    body.append(backdrop);
  }

  async function runFile() {
    if (!path) await saveAs();
    if (!path) return;
    if (dirty) await save(path);
    const ext = fs.extensionOf(path);
    if (["html", "htm"].includes(ext)) {
      desktop.openPath(path);
      return;
    }
    if (["md"].includes(ext)) {
      desktop.openPath("/system/kernel.log");
      const { markdownDocument } = await import("./runtimes/markdown.js");
      const doc = markdownDocument(await fs.readText(path));
      const blob = new Blob([doc], { type: "text/html" });
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      return;
    }
    desktop.openApp("terminal", { run: path });
    const terminal = desktop.wm.find((item) => item.key === "terminal");
    if (terminal) {
      const code = await fs.readText(path);
      const lang = { py: "python", lua: "lua", luau: "luau", js: "js", mjs: "js" }[ext] || "js";
      const { runSource } = await import("./runtimes/index.js");
      terminal.body.querySelector(".terminal-out")?.append(
        h("div", { class: "line dim" }, `▶ running ${path} (${lang})`),
      );
      const out = terminal.body.querySelector(".terminal-out");
      await runSource({
        lang,
        code,
        username,
        onOutput: (text, kind) => {
          out?.append(h("div", { class: `line${kind === "err" ? " err" : ""}` }, text.replace(/\n$/, "")));
          if (out) out.scrollTop = out.scrollHeight;
        },
      });
    }
  }

  area.addEventListener("scroll", () => {
    gutter.scrollTop = area.scrollTop;
  });

  area.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      save();
    }
    if (event.key === "Tab") {
      event.preventDefault();
      const start = area.selectionStart;
      area.setRangeText("  ", start, area.selectionEnd, "end");
      paintGutter();
    }
  });

  if (path && (await fs.exists(path))) await load(path);
  else if (args?.content) {
    area.value = args.content;
    dirty = false;
  }
  paintGutter();
  updateStatus();
  setTimeout(() => area.focus(), 120);

  return {};
}
