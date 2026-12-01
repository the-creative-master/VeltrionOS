/**
 * HTML runtimes.
 *
 * Saved pages are served from the virtual filesystem through the service
 * worker (/vfs/…) so relative assets, modules and fetch() all resolve exactly
 * like a normally hosted site. Inline pages (Code Studio) run from a sandboxed
 * srcdoc frame.
 */
import { h } from "../../core/dom.js";
import * as fs from "../../core/fs.js";

const SANDBOX = "allow-scripts allow-forms allow-modals allow-popups allow-downloads";

export function vfsUrl(path) {
  return `/vfs${fs.normalize(path)}`;
}

export function createFrame({ src, srcdoc, title = "Preview", sameOrigin = false }) {
  const frame = h("iframe", {
    class: "iframe-preview",
    /* Installed apps are served from /appfs/ by the service worker, and a
       service worker cannot reach an opaque-origin frame — so app documents
       keep same-origin access while still being script-sandboxed. */
    sandbox: sameOrigin ? `${SANDBOX} allow-same-origin` : SANDBOX,
    title,
    referrerpolicy: "no-referrer",
  });
  if (srcdoc) frame.srcdoc = srcdoc;
  if (src) frame.src = src;
  return frame;
}

export async function runHtmlFile({ body, win, args }) {
  const path = args?.path;
  if (!path) {
    body.append(h("div", { class: "empty-state" }, "No page to open"));
    return;
  }
  const url = vfsUrl(path);
  const frame = createFrame({ src: url, title: fs.baseName(path) });
  body.append(frame);
  win.setTitle(`${fs.baseName(path)} — preview`);
  return () => frame.remove();
}

/** Wrap an inline document with a devtools capture shim. */
export function inlineDocument(html) {
  const shim = `<script>
    (function () {
      const send = (level, args) => parent.postMessage({ __veltrion: "console", level, text: args.map(a => {
        try { return typeof a === "object" ? JSON.stringify(a) : String(a); } catch { return String(a); }
      }).join(" ") }, "*");
      ["log", "info", "warn", "error"].forEach((level) => {
        const original = console[level].bind(console);
        console[level] = (...args) => { send(level === "error" ? "err" : "out", args); original(...args); };
      });
      window.addEventListener("error", (event) => send("err", [event.message]));
    })();
  <\/script>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (match) => match + shim);
  return shim + html;
}
