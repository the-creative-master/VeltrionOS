/**
 * Host for marketplace apps. Picks a runtime from the app record:
 * web apps get a real served document (with its own assets), everything else
 * gets a console.
 */
import { h, clear } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { createFrame } from "./runtimes/html.js";
import { runSource } from "./runtimes/index.js";
import { readAppFiles, walkAppFiles } from "./marketplace/install.js";
import { bundleApp } from "./marketplace/bundle.js";
import * as fs from "../core/fs.js";
import { getAccount } from "../core/store.js";
import { appRoute } from "../core/public-url.js";

const MIME_BY_EXT = {
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  otf: "font/otf",
  wasm: "application/wasm",
  txt: "text/plain",
};

function dataUrl(record, path) {
  const ext = String(path).toLowerCase().split(".").pop();
  const type = MIME_BY_EXT[ext] || "application/octet-stream";
  if (typeof record.content === "string" && /^(text\/|application\/(json|javascript|xml)|image\/svg)/.test(type)) {
    return `data:${type};charset=utf-8,${encodeURIComponent(record.content)}`;
  }
  return null;
}

/**
 * Build a single self-contained document from an installed app: every relative
 * reference is swapped for an inline <style>/<script> or a data URL. Used when
 * there is no service worker to serve /appfs/.
 */
async function inlineApp(record) {
  const files = await walkAppFiles(record.id);
  const byPath = new Map(files.map((file) => [file.relative, file]));
  const entry = record.entry;
  const dir = entry.includes("/") ? entry.slice(0, entry.lastIndexOf("/")) : "";

  const resolve = (ref) => {
    let clean = String(ref).trim();
    if (!clean || /^(https?:|data:|blob:|mailto:|javascript:|\/\/|#)/i.test(clean)) return null;
    clean = clean.split("#")[0].split("?")[0];
    const base = clean.startsWith("/") ? "" : dir ? `${dir}/` : "";
    const parts = `${base}${clean.replace(/^\//, "")}`.split("/");
    const stack = [];
    for (const part of parts) {
      if (!part || part === ".") continue;
      if (part === "..") stack.pop();
      else stack.push(part);
    }
    return stack.join("/");
  };

  const html = (await fs.readText(`/apps/${record.id}/${entry}`)) || "";
  let doc = html;

  /* Stylesheets → inline <style> */
  doc = doc.replace(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi, (tag) => {
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    const target = href ? byPath.get(resolve(href)) : null;
    if (!target?.content) return tag;
    return `<style data-from="${href}">${target.content}</style>`;
  });

  /* Classic scripts → inline <script>; module scripts → data URL */
  doc = doc.replace(/<script([^>]*)\ssrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (tag, before, src, after) => {
    const target = byPath.get(resolve(src));
    if (!target) return tag;
    if (/\stype=["']module["']/i.test(before + after)) {
      const url = dataUrl(target, src);
      return url ? `<script type="module" src="${url}"></script>` : tag;
    }
    if (typeof target.content === "string") return `<script${before}${after}>\n${target.content}\n</script>`;
    return tag;
  });

  /* Everything else (images, media, fonts in CSS) → data URLs */
  doc = doc.replace(/(\s(?:src|href|poster)\s*=\s*)(["'])([^"']*)\2/gi, (whole, lead, quote, value) => {
    const key = resolve(value);
    const target = key ? byPath.get(key) : null;
    if (!target) return whole;
    const url = dataUrl(target, value);
    return url ? `${lead}${quote}${url}${quote}` : whole;
  });

  doc = doc.replace(/url\(\s*(['"]?)(\.?\/?[^)'":]+)\1\s*\)/gi, (whole, quote, value) => {
    const key = resolve(value);
    const target = key ? byPath.get(key) : null;
    const url = target ? dataUrl(target, value) : null;
    return url ? `url(${quote}${url}${quote})` : whole;
  });

  return doc;
}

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
    record.warnings?.length
      ? h(
          "span",
          { class: "chip warn", title: record.warnings.join("\n") },
          icon("info"),
          `${record.warnings.length} note${record.warnings.length > 1 ? "s" : ""}`,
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
        title: "Flatten the whole app into one index.html",
        onclick: () => flatten(),
      },
      icon("bundle"),
    ),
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

  /**
   * Compress every reachable file into one self-contained index.html and open
   * it in the editor, so a repo that needs a build step still ships as a file.
   */
  async function flatten() {
    status.firstChild.textContent = "flattening…";
    try {
      const files = await readAppFiles(record.id);
      const result = await bundleApp(files, record.entry);
      const username = getAccount()?.username || "user";
      const folder = `/home/${username}/Projects`;
      const slug = record.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";
      const path = `${folder}/${slug}-single.html`;
      await fs.mkdir(folder);
      await fs.writeFile(path, result.html, { mime: "text/html" });
      const kb = Math.max(1, Math.round(result.bytes / 1024));
      status.firstChild.textContent = `single file · ${result.inlined} files · ${kb} kB`;
      /* Opening a multi-megabyte document in the editor would stall the UI, so
         big bundles land in Files and small ones open for reading. */
      const editable = result.bytes < 1.5 * 1024 * 1024;
      if (editable) desktop.openApp("editor", { path, content: result.html });
      desktop.toasts.success(
        "One file, no dependencies",
        `${result.inlined} files inlined · ${kb} kB${result.missing.length ? ` · ${result.missing.length} missing` : ""}`,
        {
          actions: [
            editable
              ? { label: "Open", onClick: () => desktop.openApp("editor", { path, content: result.html }) }
              : { label: "Show file", onClick: () => desktop.openApp("files", { path }) },
          ],
        },
      );
    } catch (error) {
      status.firstChild.textContent = "bundle failed";
      desktop.toasts.error("Could not flatten", error.message);
    }
  }

  /** Resolve once a service worker can answer /appfs/ requests for us. */
  async function serviceWorkerReady() {
    if (!("serviceWorker" in navigator)) return false;
    try {
      await Promise.race([navigator.serviceWorker.ready, new Promise((resolve) => setTimeout(resolve, 2500))]);
    } catch {
      return false;
    }
    return Boolean(navigator.serviceWorker.controller);
  }

  async function loadWeb() {
    status.firstChild.textContent = `serving /apps/${record.id}`;
    frame?.remove();

    if (await serviceWorkerReady()) {
      const src = `${appRoute("appfs")}${record.id}/${record.entry.split("/").map(encodeURIComponent).join("/")}`;
      frame = createFrame({ src, title: record.name, sameOrigin: true });
    } else {
      /* No service worker (private mode, file://, first paint): inline the app
         into one document so CSS/JS/images still line up. */
      const doc = await inlineApp(record);
      frame = createFrame({ srcdoc: doc, title: record.name, sameOrigin: true });
      status.firstChild.textContent = `${record.entry} · inlined (no service worker)`;
    }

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
