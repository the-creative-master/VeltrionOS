/**
 * About Veltrion OS — the story, the features, the credits.
 */
import { h } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { VERSION, FEATURES, SHORTCUTS, CHANGELOG } from "./about-data.js";
import { getAccount } from "../core/store.js";

export function mount({ body, desktop }) {
  const account = getAccount();
  const bootTime = performance.now();

  body.append(
    h(
      "div",
      { class: "about" },
      h(
        "div",
        { class: "about-hero" },
        h("div", { class: "about-mark" }, "V"),
        h(
          "div",
          {},
          h("h1", {}, "Veltrion OS"),
          h("p", {}, `${VERSION.full} · signed in as ${account?.displayName || account?.username || "guest"}`),
        ),
      ),
      h(
        "div",
        { class: "card" },
        h(
          "p",
          {},
          "Veltrion is a complete desktop environment that runs entirely in a browser tab: a window manager, a virtual filesystem, four language runtimes, a plugin marketplace that installs straight from GitHub, and a proxy browser that can reach the real web through a wisp relay.",
        ),
        h(
          "p",
          { style: { marginTop: "10px" } },
          "Nothing is uploaded. Passwords are stretched with PBKDF2-SHA256 and kept locally, and the recovery key is the one thing that survives a cleared browser.",
        ),
      ),
      h("div", { class: "sidebar-label", style: { padding: "20px 0 8px" } }, "What is inside"),
      h(
        "div",
        { class: "repo-grid", style: { marginTop: "0" } },
        ...FEATURES.map((feature) =>
          h(
            "div",
            { class: "repo-card", style: { cursor: "default" } },
            h(
              "div",
              { class: "row", style: { gap: "8px" } },
              h("span", { class: "app-icon", style: { "--app-color": "var(--accent)", width: "26px", height: "26px", borderRadius: "8px" } }, icon(feature.icon)),
              h("span", { class: "repo-name" }, feature.title),
            ),
            h("span", { class: "repo-desc", style: { WebkitLineClamp: "3", minHeight: "4.2em" } }, feature.body),
          ),
        ),
      ),
      h("div", { class: "sidebar-label", style: { padding: "20px 0 8px" } }, "Shortcuts"),
      h(
        "div",
        { class: "card" },
        ...SHORTCUTS.map(([keys, description]) =>
          h(
            "div",
            { class: "setting-row", style: { padding: "8px 0" } },
            h("div", { class: "grow", style: { fontSize: "12.5px" } }, description),
            h("span", { class: "chip mono" }, keys),
          ),
        ),
      ),
      h("div", { class: "sidebar-label", style: { padding: "20px 0 8px" } }, "Credits"),
      h(
        "div",
        { class: "card" },
        h(
          "div",
          { class: "credit-list" },
          h("div", {}, h("b", {}, "Inspired by AnuraOS"), " — Veltrion exists because AnuraOS proved a browser could be a computer."),
          h("div", {}, h("b", {}, "Scramjet / epoxy / bare-mux"), " — Mercury Workshop. The proxy engine Veltriax runs on."),
          h("div", {}, h("b", {}, "wisp-js"), " — the relay protocol and its reference server."),
          h("div", {}, h("b", {}, "Pyodide"), " — CPython compiled to WebAssembly."),
          h("div", {}, h("b", {}, "fengari"), " — Lua 5.3 in JavaScript."),
          h("div", {}, h("b", {}, "luau-web"), " — Luau bindings for the web."),
          h("div", {}, h("b", {}, "three.js"), " — the boot animation."),
          h("div", {}, h("b", {}, "Vite"), " — the build."),
        ),
      ),
      h("div", { class: "sidebar-label", style: { padding: "20px 0 8px" } }, "Changelog"),
      h(
        "div",
        { class: "card" },
        ...CHANGELOG.map((entry) =>
          h(
            "div",
            {},
            h("div", { class: "row between" }, h("b", { style: { fontSize: "12.5px" } }, entry.version), h("span", { class: "hint" }, entry.date)),
            h(
              "ul",
              { style: { margin: "8px 0 0", paddingLeft: "18px", fontSize: "12px", color: "var(--muted)", lineHeight: "1.7" } },
              ...entry.notes.map((note) => h("li", {}, note)),
            ),
          ),
        ),
      ),
      h(
        "div",
        { class: "row", style: { gap: "8px", marginTop: "20px", flexWrap: "wrap" } },
        h("span", { class: "chip ok" }, "kernel online"),
        h("span", { class: "chip accent" }, `boot ${Math.round(bootTime)} ms`),
        h("span", { class: "chip" }, `${navigator.hardwareConcurrency || "?"} cores`),
        h(
          "button",
          { class: "btn small", type: "button", onclick: () => desktop.openApp("settings", { section: "system" }) },
          icon("settings"),
          "System settings",
        ),
      ),
    ),
  );

  return {};
}
