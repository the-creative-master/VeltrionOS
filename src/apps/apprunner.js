/**
 * Host for marketplace apps. Picks a runtime from the app record:
 * web apps get a real served document (with its own assets), everything else
 * gets a console.
 */
import { h, clear } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { createFrame } from "./runtimes/html.js";
import { runSource } from "./runtimes/index.js";
import { readAppFiles } from "./marketplace/install.js";
import * as fs from "../core/fs.js";
import { getAccount } from "../core/store.js";

export async function mount({ body, app, desktop, win }) {
  const record = app;
  const root = h("div", { class: "app-shell", style: { height: "100%" } });
  const output = h("div", { class: "runner-output" });
  const content = h("div", { class: "grow", style: { display: "flex", flexDirection: "column", minHeight: "0", position: "relative" } });
  const status = h("div", { class: "app-status" }, h("span", {}, `${record.language} · ${record.entry}`));
  const runBtn = h("button", { class: "btn small primary", type: "button", onclick: () => run() }, icon("play"), "Run");
  const stopBtn = h("button", { class: "btn small", type: "button", style: { display: "none" }, onclick: () => reload() }, icon("refresh"), "Restart");

  const toolbar = h(
    "div",
    { class: "app-toolbar" },
    h("span", { class: "app-icon", style: { "--app-color": record.color || "var(--accent)", width: "26px", height: "26px", borderRadius: "8px" } }, icon(record.icon || "cube")),
    h("span", { style: { fontSize: "12.5px", fontWeight: 600 } }, record.name),
    record.source?.url
      ? h(
          "a",
          { href: record.source.url, target: "_blank", rel: "noreferrer", class: "chip", style: { textDecoration: "none" } },
          icon("github"),
          `${record.source.owner}/${record.source.repo}`,
        )
      : null,
    h("div", { class: "spacer" }),
    runBtn,
    stopBtn,
    h(
      "button",
      {
        class: "icon-btn",
        type: "button",
        title: "Open files",
        onclick: () => desktop.openApp("files", { path: `/apps/${record.id}` }),
      },
      icon("files"),
    ),
    h(
      "button",
      {
        class: "icon-btn",
        type: "button",
        title: "Edit entry file",
        onclick: () => desktop.openApp("editor", { path: `/apps/${record.id}/${record.entry}` }),
      },
      icon("editor"),
    ),
  );

  root.append(toolbar, content, status);
  body.append(root);
  win.setTitle(record.name);

  const isWeb = ["html", "bundle", "markdown"].includes(record.language);
  let frame = null;

  async function run() {
    if (isWeb) return loadWeb();
    runBtn.disabled = true;
    status.firstChild.textContent = `running ${record.language}…`;
    clear(output);
    content.append(output);
    const entryPath = `/apps/${record.id}/${record.entry}`;
    let code = "";
    try {
      code = await fs.readText(entryPath);
    } catch (error) {
      output.append(h("div", { class: "err" }, `Cannot read ${entryPath}`));
      runBtn.disabled = false;
      return;
    }

    const files = await readAppFiles(record.id);
    const snapshot = {};
    for (const [name, value] of Object.entries(files)) snapshot[`/apps/${record.id}/${name}`] = value;

    const result = await runSource({
      lang: record.language,
      code,
      files: snapshot,
      username: getAccount()?.username || "user",
      onOutput: (text, kind) => {
        output.append(h("span", { class: kind === "err" ? "err" : "" }, text));
        output.scrollTop = output.scrollHeight;
      },
      onPreview: (doc) => {
        const preview = createFrame({ srcdoc: doc, title: record.name });
        content.prepend(preview);
      },
    });
    status.firstChild.textContent = result.ok ? "finished" : "exited with errors";
    runBtn.disabled = false;
    stopBtn.style.display = "";
  }

  async function loadWeb() {
    status.firstChild.textContent = `serving /apps/${record.id}`;
    frame?.remove();
    const src = `/appfs/${record.id}/${record.entry.split("/").map(encodeURIComponent).join("/")}`;
    frame = createFrame({ src, title: record.name });
    frame.style.background = "#fff";
    content.append(frame);
    runBtn.style.display = "none";
    stopBtn.style.display = "";
  }

  function reload() {
    runBtn.style.display = "";
    stopBtn.style.display = "none";
    clear(content);
    run();
  }

  if (isWeb) await loadWeb();
  else {
    status.firstChild.textContent = "press Run to execute";
    content.append(
      h(
        "div",
        { class: "empty-state" },
        icon("play"),
        h("div", {}, `${record.name} is ready to run`),
        h("div", { class: "hint" }, `${record.language} · ${record.entry}`),
        h("button", { class: "btn small primary", type: "button", onclick: () => run() }, "Run now"),
      ),
    );
  }

  return () => frame?.remove();
}
