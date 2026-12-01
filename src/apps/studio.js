/**
 * Code Studio — write, run and publish apps without leaving the desktop.
 *
 * Languages are handled by the runtime dispatcher: Pyodide for Python,
 * fengari for Lua, luau-web for Luau, workers for JS/Node, sandboxed frames for
 * the web languages.
 */
import { h, clear } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { LANGUAGES, languageForExtension, runSource, inlineDocument, createFrame, markdownDocument } from "./runtimes/index.js";
import * as fs from "../core/fs.js";
import { getAccount, uid, emit } from "../core/store.js";
import { installApp } from "./marketplace/install.js";
import { showMenu } from "../shell/menu.js";

const LAST_LANGUAGE_KEY = "veltrion.studio.lang";

function rememberedLanguage() {
  try {
    return localStorage.getItem(LAST_LANGUAGE_KEY);
  } catch {
    return null;
  }
}

export async function mount({ body, desktop, args, win }) {
  const username = getAccount()?.username || "user";
  /* An explicit request wins (the marketplace and terminal open the studio per
     language), then the file being edited, then whatever was used last. */
  const requested = typeof args?.lang === "string" ? args.lang : typeof args?.language === "string" ? args.language : null;
  const remembered = rememberedLanguage();
  let language = requested
    ? LANGUAGES.find((lang) => lang.id === requested) || LANGUAGES[0]
    : args?.path
      ? languageForExtension(fs.extensionOf(args.path))
      : LANGUAGES.find((lang) => lang.id === remembered) || LANGUAGES.find((lang) => lang.id === "js") || LANGUAGES[0];
  let bundle = {};
  if (language.kind === "web-bundle") {
    bundle = typeof language.starter === "object" ? { ...language.starter } : {};
  }
  let activeBundleFile = "index.html";
  let source = "";
  let outputText = "";
  let savedPath = args?.path || null;
  let dirty = false;
  let viewMode = language.kind === "web" || language.kind === "web-bundle" || language.kind === "markdown" ? "split" : "output";

  /* ------------------------------------------------------------- layout --- */
  const langList = h("div", { class: "lang-list" });
  const side = h("div", { class: "studio-side" }, h("div", { class: "sidebar-label", style: { padding: "0 0 6px" } }, "Languages"), langList);
  const editorGutter = h("div", { class: "editor-gutter" }, "1");
  const textarea = h("textarea", {
    class: "editor-area",
    spellcheck: "false",
    autocomplete: "off",
    oninput: () => {
      dirty = true;
      paintGutter();
      updateStatus();
    },
  });
  const tabsRow = h("div", { class: "row", style: { gap: "4px", padding: "0 10px", display: "none" } });
  const editorHost = h("div", { class: "studio-editor" }, editorGutter, textarea);
  const output = h("div", { class: "studio-output" });
  const previewHost = h("div", { class: "studio-editor", style: { display: "none", background: "#fff" } });
  const main = h("div", { class: "studio-main" }, tabsRow, editorHost, output, previewHost);

  const nameLabel = h("span", { style: { fontSize: "11.5px", color: "var(--dim)", fontFamily: "var(--mono)" } });
  const statusDot = h("span", { class: "dot" });

  const runBtn = h("button", { class: "btn small primary", type: "button", onclick: () => run() }, icon("play"), "Run");
  const saveBtn = h("button", { class: "btn small", type: "button", onclick: () => save(), title: "Save to the virtual filesystem" }, icon("download"), "Save");
  const publishBtn = h(
    "button",
    { class: "btn small", type: "button", onclick: () => publish() },
    icon("upload"),
    "Publish app",
  );
  const modeBtn = h(
    "button",
    { class: "btn small ghost", type: "button", onclick: () => cycleMode() },
    icon("layers"),
    "Split",
  );
  const formatSelect = h("select", {
    class: "select",
    style: { width: "auto", minHeight: "30px", height: "30px", padding: "0 30px 0 10px", fontSize: "12px" },
    onchange: (event) => changeLanguage(event.target.value),
  });

  const toolbar = h(
    "div",
    { class: "app-toolbar" },
    h("div", { class: "row", style: { gap: "8px" } }, statusDot, nameLabel),
    h("div", { class: "spacer" }),
    formatSelect,
    modeBtn,
    saveBtn,
    publishBtn,
    runBtn,
  );
  const status = h("div", { class: "app-status" }, h("span", {}, "ready"), h("span", { class: "spacer" }));

  body.append(h("div", { class: "code-studio" }, side, h("div", { class: "app-shell", style: { flex: "1" } }, toolbar, main, status)));

  /* ------------------------------------------------------------ helpers --- */
  function paintGutter() {
    const lines = textarea.value.split("\n").length;
    if (editorGutter.childElementCount !== lines) {
      editorGutter.textContent = Array.from({ length: lines }, (_, i) => i + 1).join("\n");
    }
  }

  function updateStatus() {
    const chars = textarea.value.length;
    const lines = textarea.value.split("\n").length;
    status.firstChild.textContent = `${lines} lines · ${chars} chars${dirty ? " · unsaved" : ""}`;
    nameLabel.textContent = savedPath ? fs.baseName(savedPath) : `untitled.${language.ext}`;
    statusDot.style.color = dirty ? "var(--warn)" : "var(--ok)";
  }

  function writeOut(text, kind = "out") {
    outputText += text;
    const span = h("span", { class: kind === "err" ? "err" : "" }, text);
    output.append(span);
    output.scrollTop = output.scrollHeight;
  }

  function emptyOut() {
    clear(output);
    outputText = "";
    output.append(
      h(
        "div",
        { class: "studio-hint" },
        icon("play"),
        h("span", {}, "Run with Ctrl+Enter (⌘+Enter) — output and errors land here."),
      ),
    );
  }

  function clearOut() {
    outputText = "";
    emptyOut();
  }

  function currentSource() {
    if (language.kind === "web-bundle") {
      return bundle[activeBundleFile] ?? "";
    }
    return textarea.value;
  }

  function bundleDocument() {
    const html = bundle["index.html"] || "";
    const css = bundle["style.css"] || "";
    const js = bundle["app.js"] || "";
    let doc = html;
    if (!/<script/i.test(doc) && js) doc = doc.replace(/<\/body>/i, `<script>\n${js}\n</script>\n</body>`);
    if (!/<style/i.test(doc) && css) doc = doc.replace(/<\/head>/i, `<style>\n${css}\n</style>\n</head>`);
    return doc || `<body style="font-family:system-ui;background:#0a0a16;color:#fff">${js}</body>`;
  }

  function renderTabs() {
    if (language.kind !== "web-bundle") {
      tabsRow.style.display = "none";
      tabsRow.replaceChildren();
      return;
    }
    tabsRow.style.display = "";
    tabsRow.replaceChildren(
      ...Object.keys(bundle).map((name) =>
        h(
          "button",
          {
            class: `market-tab${activeBundleFile === name ? " active" : ""}`,
            type: "button",
            style: { padding: "5px 10px" },
            onclick: () => {
              bundle[activeBundleFile] = textarea.value;
              activeBundleFile = name;
              textarea.value = bundle[name] ?? "";
              paintGutter();
              renderTabs();
            },
          },
          name,
        ),
      ),
    );
  }

  function setLanguage(id) {
    language = LANGUAGES.find((lang) => lang.id === id) || LANGUAGES[0];
    savedPath = null;
    if (language.kind === "web-bundle") {
      bundle = typeof language.starter === "object" ? { ...language.starter } : {};
      activeBundleFile = "index.html";
      textarea.value = bundle["index.html"];
    } else if (typeof language.starter === "string") {
      textarea.value = language.starter;
    } else {
      textarea.value = "";
    }
    dirty = false;
    renderLanguages();
    renderTabs();
    paintGutter();
    updateStatus();
    viewMode = ["web", "web-bundle", "markdown"].includes(language.kind) ? "split" : "output";
    applyMode();
    clearOut();
    if (["web", "web-bundle", "markdown"].includes(language.kind)) run();
  }

  function changeLanguage(id) {
    setLanguage(id);
    formatSelect.value = id;
    try {
      localStorage.setItem(LAST_LANGUAGE_KEY, id);
    } catch {
      /* private mode — remembering is optional */
    }
  }

  function renderLanguages() {
    langList.replaceChildren(
      ...LANGUAGES.map((lang) =>
        h(
          "button",
          {
            class: `lang-item${lang.id === language.id ? " active" : ""}`,
            type: "button",
            title: lang.description,
            onclick: () => changeLanguage(lang.id),
          },
          h("span", { class: "lang-dot", style: { background: lang.color } }),
          h("span", { class: "grow" }, lang.name),
        ),
      ),
    );
    formatSelect.replaceChildren(...LANGUAGES.map((lang) => h("option", { value: lang.id, selected: lang.id === language.id }, lang.name)));
  }

  function applyMode() {
    const label = { split: "Split", output: "Editor", preview: "Preview" }[viewMode];
    modeBtn.lastChild.textContent = label;
    const showEditor = viewMode !== "preview";
    editorHost.style.display = showEditor ? "" : "none";
    const hasPreview = ["web", "web-bundle", "markdown"].includes(language.kind);
    previewHost.style.display = hasPreview && viewMode !== "output" ? "" : "none";
    output.style.display = viewMode === "preview" && hasPreview ? "none" : "";
    previewHost.style.flex = "1";
  }

  function cycleMode() {
    const hasPreview = ["web", "web-bundle", "markdown"].includes(language.kind);
    const order = hasPreview ? ["split", "output", "preview"] : ["output", "split"];
    viewMode = order[(order.indexOf(viewMode) + 1) % order.length];
    applyMode();
    if (viewMode !== "output" && hasPreview) run();
  }

  /* ---------------------------------------------------------------- run --- */
  let running = false;

  async function run() {
    if (running) return;
    if (language.kind === "web-bundle") bundle[activeBundleFile] = textarea.value;
    running = true;
    runBtn.disabled = true;
    status.firstChild.textContent = "running…";
    clearOut();
    const started = performance.now();

    const handleOutput = (text, kind) => writeOut(text, kind);
    const handlePreview = (doc) => {
      clear(previewHost);
      const frame = createFrame({ srcdoc: inlineDocument(doc), title: "Preview" });
      previewHost.append(frame);
      applyMode();
    };

    try {
      const result = await runSource({
        lang: language.id,
        code: language.kind === "web-bundle" ? bundleDocument() : textarea.value,
        username,
        onOutput: handleOutput,
        onPreview: handlePreview,
      });
      const duration = Math.round(performance.now() - started);
      status.firstChild.textContent = result.ok ? `finished in ${duration} ms` : "exited with errors";
      if (result.ok && !outputText) writeOut(`[veltrion] process finished in ${duration} ms\n`, "dim");
    } catch (error) {
      writeOut(`${error.stack || error.message}\n`, "err");
      status.firstChild.textContent = "failed";
    } finally {
      running = false;
      runBtn.disabled = false;
    }
  }

  /* --------------------------------------------------------------- save --- */
  async function save() {
    const account = getAccount();
    const folder = `/home/${account?.username || "user"}/Projects`;
    let target = savedPath;
    if (!target) {
      const name = `untitled.${language.ext}`;
      let candidate = fs.joinPath(folder, name);
      let index = 2;
      while (await fs.exists(candidate)) candidate = fs.joinPath(folder, `untitled ${index++}.${language.ext}`);
      target = candidate;
    }
    await fs.writeFile(target, currentSource(), { mime: fs.mimeFor(target) });
    savedPath = target;
    dirty = false;
    updateStatus();
    desktop.toasts.success("Saved", target);
  }

  /* ------------------------------------------------------------ publish --- */
  async function publish() {
    const input = h("input", { class: "input", value: savedPath ? fs.baseName(savedPath).replace(/\.[^.]+$/, "") : "My App" });
    const error = h("div", { class: "error-text" });
    const go = async () => {
      const name = input.value.trim() || "My App";
      try {
        const files = {};
        if (language.kind === "web-bundle") {
          bundle[activeBundleFile] = textarea.value;
          Object.assign(files, bundle);
          files["index.html"] = bundleDocument();
        } else {
          files[`index.${language.ext}`] = textarea.value;
        }
        const record = await installApp({
          desktop,
          name,
          language: language.id,
          files,
          entry: files["index.html"] ? "index.html" : `index.${language.ext}`,
          color: language.color,
          icon: language.kind === "web" || language.kind === "web-bundle" ? "browser" : language.id === "python" ? "python" : "studio",
        });
        backdrop.remove();
        desktop.toasts.success("App published", `“${name}” is on your dock and in the launcher.`);
        emit("apps", null);
        desktop.refreshInstalled();
        win.setTitle(`Code Studio — ${record.name}`);
      } catch (err) {
        error.textContent = err.message;
      }
    };
    const modal = h(
      "div",
      { class: "modal rim" },
      h("h3", {}, "Publish as an app"),
      h("p", {}, "Saves every file into /apps and adds a launcher entry. You can edit or uninstall it from the Marketplace."),
      h("div", { style: { marginTop: "14px" } }, h("div", { class: "field" }, h("label", {}, "App name"), input), error),
      h(
        "div",
        { class: "modal-actions" },
        h("button", { class: "btn", type: "button", onclick: () => backdrop.remove() }, "Cancel"),
        h("button", { class: "btn primary", type: "button", onclick: go }, "Publish"),
      ),
    );
    const backdrop = h("div", { class: "modal-backdrop" }, modal);
    body.append(backdrop);
    setTimeout(() => input.select(), 60);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") go();
    });
  }

  /* ---------------------------------------------------------------- init --- */
  emptyOut();
  renderLanguages();
  formatSelect.value = language.id;

  if (args?.path && (await fs.exists(args.path))) {
    textarea.value = await fs.readText(args.path);
    savedPath = args.path;
    language = languageForExtension(fs.extensionOf(args.path));
    formatSelect.value = language.id;
    renderLanguages();
    if (fs.extensionOf(args.path) === "py") language = LANGUAGES.find((l) => l.id === "python");
    textarea.value = await fs.readText(args.path);
  } else if (language.kind === "web-bundle") {
    textarea.value = bundle["index.html"] || "";
  } else {
    textarea.value = typeof language.starter === "string" ? language.starter : "";
  }

  renderTabs();
  paintGutter();
  updateStatus();
  applyMode();
  if (["web", "web-bundle", "markdown"].includes(language.kind)) setTimeout(run, 60);

  textarea.addEventListener("scroll", () => {
    editorGutter.scrollTop = textarea.scrollTop;
  });

  const onKey = (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      save();
    }
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      run();
    }
    if (event.key === "Tab" && event.target === textarea) {
      event.preventDefault();
      const start = textarea.selectionStart;
      textarea.setRangeText("  ", start, textarea.selectionEnd, "end");
      paintGutter();
    }
  };
  textarea.addEventListener("keydown", onKey);

  win.setTitle(`Code Studio — ${language.name}`);

  return () => {
    textarea.removeEventListener("keydown", onKey);
  };
}
