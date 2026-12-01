/**
 * Marketplace — pull a GitHub repository in as a desktop app, or publish
 * something you wrote in the Code Studio.
 */
import { h, clear, formatBytes, relativeTime } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { LANGUAGES } from "./runtimes/index.js";
import { CURATED, analyzeEntry, detectEntry, downloadRepo, parseRepoInput, searchRepos } from "./marketplace/github.js";
import { bundleApp } from "./marketplace/bundle.js";
import { installApp, listApps, readAppFiles, uninstallApp } from "./marketplace/install.js";
import { showMenu } from "../shell/menu.js";

export function mount({ body, desktop, args }) {
  let tab = args?.tab || "import";
  const bodyHost = h("div", { class: "market-body" });

  const tabs = [
    { id: "import", label: "Import repo", icon: "github" },
    { id: "discover", label: "Discover", icon: "search" },
    { id: "studio", label: "Code Studio", icon: "studio" },
    { id: "installed", label: "Installed", icon: "layers" },
  ];

  const tabBar = h(
    "div",
    { class: "market-tabs" },
    ...tabs.map((item) =>
      h(
        "button",
        {
          class: `market-tab${tab === item.id ? " active" : ""}`,
          type: "button",
          "data-tab": item.id,
          onclick: (event) => {
            tab = item.id;
            [...tabBar.children].forEach((child) => child.classList.toggle("active", child.dataset.tab === tab));
            render();
          },
        },
        icon(item.icon),
        item.label,
      ),
    ),
    h("div", { class: "spacer" }),
    h(
      "button",
      { class: "btn small primary", type: "button", onclick: () => desktop.openApp("studio") },
      icon("plus"),
      "New app",
    ),
  );

  body.append(h("div", { class: "market" }, tabBar, bodyHost));

  /* --------------------------------------------------------------- tabs --- */
  function render() {
    clear(bodyHost);
    if (tab === "import") bodyHost.append(renderImport());
    else if (tab === "discover") bodyHost.append(renderDiscover());
    else if (tab === "studio") bodyHost.append(renderStudio());
    else bodyHost.append(renderInstalled());
  }

  /* -------------------------------------------------------------- import --- */
  function renderImport() {
    const input = h("input", {
      class: "input",
      placeholder: "owner/repo   e.g. jakesgordon/javascript-tetris   (add @branch or /subfolder)",
      spellcheck: "false",
    });
    const goBtn = h("button", { class: "btn primary", type: "button" }, icon("download"), "Import");
    const log = h("div", { class: "stack", style: { marginTop: "16px" } });

    const start = async (value) => {
      clear(log);
      goBtn.disabled = true;
      let parsed;
      try {
        parsed = parseRepoInput(value);
      } catch (error) {
        log.append(h("div", { class: "error-text" }, error.message));
        goBtn.disabled = false;
        return;
      }

      const statusLine = h("div", { class: "hint" }, `Fetching ${parsed.owner}/${parsed.repo}…`);
      const bar = h("i", { style: { width: "4%" } });
      const progress = h(
        "div",
        { class: "card" },
        h("div", { class: "row between" }, h("b", { style: { fontSize: "12.5px" } }, `${parsed.owner}/${parsed.repo}`), h("span", { class: "spinner" })),
        statusLine,
        h("div", { class: "meter", style: { marginTop: "10px" } }, bar),
      );
      log.append(progress);

      try {
        const { files, meta } = await downloadRepo({
          ...parsed,
          onProgress: (event) => {
            statusLine.textContent = event.message;
            if (event.progress !== undefined) bar.style.width = `${Math.max(6, event.progress * 100)}%`;
          },
        });
        bar.style.width = "100%";
        progress.querySelector(".spinner")?.remove();
        const detected = detectEntry(files);
        const fileCount = Object.keys(files).length;
        const bytes = Object.values(files).reduce((total, value) => total + (typeof value === "string" ? value.length : value.size || 0), 0);

        const nameInput = h("input", { class: "input", value: meta.repo.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) });
        const langSelect = h(
          "select",
          { class: "select" },
          LANGUAGES.map((language) =>
            h("option", { value: language.id, selected: language.id === detected.language }, language.name),
          ),
        );
        const entrySelect = h(
          "select",
          { class: "select" },
          Object.keys(files)
            .filter((path) => /\.(html?|md|js|mjs|py|lua|luau)$/i.test(path))
            .slice(0, 120)
            .map((path) => h("option", { value: path, selected: path === detected.entry }, path)),
        );

        /* Notes about what the chosen entry still needs (bundler output,
           assets missing from the snapshot). Recomputed when the entry changes. */
        const entryNotes = h("div", { class: "stack", style: { gap: "4px" } });
        const analysisFor = (entry) => analyzeEntry(files, entry);
        const refreshNotes = () => {
          const { baseDir, warnings } = analysisFor(entrySelect.value || detected.entry);
          entryNotes.replaceChildren(
            ...warnings.map((text) =>
              h("div", { class: "hint warn" }, icon("info"), h("span", {}, text)),
            ),
            baseDir
              ? h("div", { class: "hint" }, icon("folder"), h("span", {}, `Served from /${baseDir}/ — sibling files resolve next to it.`))
              : null,
          );
        };
        entrySelect.addEventListener("change", refreshNotes);
        refreshNotes();

        const installBtn = h(
          "button",
          { class: "btn primary", type: "button" },
          icon("check"),
          "Install on the dock",
        );

        installBtn.addEventListener("click", async () => {
          installBtn.disabled = true;
          installBtn.textContent = "Installing…";
          try {
            const record = await installApp({
              desktop,
              name: nameInput.value.trim() || meta.repo,
              language: langSelect.value,
              files,
              entry: entrySelect.value || detected.entry,
              ...analysisFor(entrySelect.value || detected.entry),
              description: meta.description || `Imported from ${meta.fullName}`,
              color: languageColor(langSelect.value),
              icon: languageIcon(langSelect.value),
              source: {
                type: "github",
                owner: meta.owner,
                repo: meta.repo,
                branch: meta.branch,
                subpath: meta.subpath,
                url: meta.htmlUrl,
                stars: meta.stars,
              },
            });
            desktop.toasts.success("App installed", `${record.name} — open it from the launcher.`, {
              actions: [{ label: "Open", onClick: () => desktop.openApp(record.id) }],
            });
            tab = "installed";
            [...tabBar.children].forEach((child) => child.classList.toggle("active", child.dataset.tab === tab));
            render();
          } catch (error) {
            desktop.toasts.error("Install failed", error.message);
            installBtn.disabled = false;
            installBtn.textContent = "Install on the dock";
          }
        });

        log.append(
          h(
            "div",
            { class: "card" },
            h(
              "div",
              { class: "card-head" },
              h(
                "div",
                {},
                h("h4", {}, `Ready to install · ${fileCount} files · ${formatBytes(bytes)}`),
                h("p", {}, `${meta.stars ?? 0} stars · ${meta.license || "no license"} · branch ${meta.branch}`),
              ),
            ),
            h(
              "div",
              { class: "stack" },
              h("div", { class: "field" }, h("label", {}, "App name"), nameInput),
              h(
                "div",
                { class: "row", style: { gap: "10px", alignItems: "flex-end" } },
                h("div", { class: "field grow" }, h("label", {}, "Runtime"), langSelect),
                h("div", { class: "field grow" }, h("label", {}, "Entry file"), entrySelect),
              ),
              entryNotes,
              h(
                "div",
                { class: "hint" },
                "Imported code runs locally. Only install repositories you trust — a web app shares this page's origin.",
              ),
              h(
                "div",
                { class: "row", style: { gap: "8px" } },
                installBtn,
                h(
                  "button",
                  {
                    class: "btn",
                    type: "button",
                    title: "Inline every reachable file into one index.html",
                    onclick: async (event) => {
                      const button = event.currentTarget;
                      button.disabled = true;
                      button.textContent = "Flattening…";
                      try {
                        const { record, result } = await installSingleFile({
                          name: nameInput.value.trim() || meta.repo,
                          files,
                          entry: entrySelect.value || detected.entry,
                          description: meta.description || `Imported from ${meta.fullName}`,
                          color: languageColor("html"),
                          icon: languageIcon("html"),
                          source: {
                            type: "github",
                            owner: meta.owner,
                            repo: meta.repo,
                            branch: meta.branch,
                            subpath: meta.subpath,
                            url: meta.htmlUrl,
                            stars: meta.stars,
                          },
                        });
                        desktop.toasts.success(
                          "Installed as one file",
                          `${result.inlined} files → ${formatBytes(result.bytes)}${result.missing.length ? ` · ${result.missing.length} missing` : ""}`,
                          { actions: [{ label: "Open", onClick: () => desktop.openApp(record.id) }] },
                        );
                        tab = "installed";
                        [...tabBar.children].forEach((child) => child.classList.toggle("active", child.dataset.tab === tab));
                        render();
                      } catch (error) {
                        desktop.toasts.error("Could not flatten", error.message);
                        button.disabled = false;
                        button.textContent = "Install as one file";
                      }
                    },
                  },
                  icon("bundle"),
                  "Install as one file",
                ),
              ),
            ),
          ),
        );
      } catch (error) {
        progress.querySelector(".spinner")?.remove();
        statusLine.textContent = error.message;
        statusLine.className = "error-text";
        log.append(
          h(
            "div",
            { class: "card" },
            h(
              "p",
              { class: "hint" },
              "If this is a private repository or GitHub is rate limiting, wait a minute and try again. You can also download the repo as a zip and upload it from the Files app.",
            ),
          ),
        );
      } finally {
        goBtn.disabled = false;
      }
    };

    goBtn.addEventListener("click", () => start(input.value));
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") start(input.value);
    });

    const curated = h(
      "div",
      { class: "stack", style: { marginTop: "22px" } },
      ...CURATED.map((shelf) =>
        h(
          "div",
          {},
          h("div", { class: "sidebar-label", style: { padding: "0 0 6px" } }, shelf.label),
          h(
            "div",
            { class: "repo-grid" },
            ...shelf.items.map((item) =>
              h(
                "button",
                {
                  class: "repo-card",
                  type: "button",
                  onclick: () => {
                    input.value = `${item.owner}/${item.repo}`;
                    start(input.value);
                    bodyHost.scrollIntoView({ block: "start" });
                    bodyHost.scrollTop = 0;
                  },
                },
                h("span", { class: "repo-name" }, `${item.owner}/${item.repo}`),
                h("span", { class: "repo-desc" }, item.why),
                h("span", { class: "repo-meta" }, h("span", {}, "github"), h("span", { class: "sep" }, "·"), h("span", {}, "one-click import")),
              ),
            ),
          ),
        ),
      ),
    );

    return h(
      "div",
      {},
      h(
        "div",
        { class: "market-hero" },
        h("h2", {}, "Bring any GitHub repository to your desktop"),
        h(
          "p",
          {},
          "Paste owner/repo (optionally owner/repo@branch/subfolder). Veltrion downloads the tree, picks an entry point and installs it as a first-class app — HTML, Python, Lua, Luau, JS and Node all run locally.",
        ),
        h("div", { class: "import-box" }, input, goBtn),
      /* Say it up front: a repository is not an installer. */
      h(
        "div",
        { class: "notice", role: "note" },
        icon("info"),
        h(
          "div",
          {},
          h("b", {}, "Not every repository will install, and even fewer will run cleanly."),
          h(
            "p",
            {},
            "A repo is source code, not a finished app. Expect failures when it needs a build step (Vite, Webpack, TypeScript), npm packages in ",
            h("code", {}, "node_modules"),
            ", a server or database, private fonts and APIs, or files above the download cap. Veltrion keeps whatever it can fetch, picks an entry page, and tells you what is missing — use “Install as one file” for repos that are spread across many modules.",
          ),
        ),
      ),
      ),
      log,
      curated,
    );
  }

  /* ------------------------------------------------------------ discover --- */
  function renderDiscover() {
    const input = h("input", {
      class: "input",
      placeholder: "Search GitHub — “canvas game”, “pixel art”, “python examples”…",
    });
    const results = h("div", { class: "repo-grid" });
    const status = h("div", { class: "hint", style: { marginTop: "12px" } });
    const disclaimer = h(
      "p",
      { class: "hint", style: { marginTop: "10px" } },
      "Search results are unfiltered GitHub repositories — many are libraries, tutorials or half-finished experiments. Check for a root ",
      h("code", {}, "index.html"),
      " or a runnable script before installing.",
    );

    const doSearch = async () => {
      const query = input.value.trim();
      if (!query) return;
      clear(results);
      status.textContent = "Searching GitHub…";
      try {
        const repos = await searchRepos(query);
        status.textContent = `${repos.length} repositories · click one to import`;
        results.replaceChildren(
          ...repos.map((repo) =>
            h(
              "button",
              {
                class: "repo-card",
                type: "button",
                onclick: () => {
                  tab = "import";
                  [...tabBar.children].forEach((child) => child.classList.toggle("active", child.dataset.tab === tab));
                  render();
                  const field = bodyHost.querySelector(".import-box .input");
                  const button = bodyHost.querySelector(".import-box .btn");
                  if (field) field.value = repo.full_name;
                  button?.click();
                },
              },
              h("span", { class: "repo-name" }, repo.full_name),
              h("span", { class: "repo-desc" }, repo.description || "No description"),
              h(
                "span",
                { class: "repo-meta" },
                h("span", {}, `★ ${repo.stargazers_count}`),
                h("span", {}, repo.language || "mixed"),
              ),
            ),
          ),
        );
      } catch (error) {
        status.textContent = error.message;
      }
    };

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") doSearch();
    });

    return h(
      "div",
      {},
      h(
        "div",
        { class: "market-hero" },
        h("h2", {}, "Discover"),
        h("p", {}, "Search GitHub directly. Anything with an index.html, a .py, a .lua or a package.json can become an app."),
        h("div", { class: "import-box" }, input, h("button", { class: "btn primary", type: "button", onclick: doSearch }, icon("search"), "Search")),
      ),
      status,
      disclaimer,
      results,
    );
  }

  /* -------------------------------------------------------------- studio --- */
  function renderStudio() {
    return h(
      "div",
      {},
      h(
        "div",
        { class: "market-hero" },
        h("h2", {}, "Write something"),
        h("p", {}, "The Code Studio runs eight languages locally. Publish in one click and your app lands on the dock."),
      ),
      h(
        "div",
        { class: "repo-grid" },
        ...LANGUAGES.map((language) =>
          h(
            "button",
            {
              class: "repo-card",
              type: "button",
              onclick: () => desktop.openApp("studio", { lang: language.id }),
            },
            h(
              "div",
              { class: "row", style: { gap: "8px" } },
              h("span", { style: { width: "9px", height: "9px", borderRadius: "50%", background: language.color } }),
              h("span", { class: "repo-name" }, language.name),
            ),
            h("span", { class: "repo-desc" }, language.description),
            h("span", { class: "repo-meta" }, h("span", {}, `.${language.ext}`)),
          ),
        ),
      ),
      h(
        "div",
        { class: "card", style: { marginTop: "18px" } },
        h(
          "div",
          { class: "row", style: { gap: "12px" } },
          h("span", { class: "app-icon", style: { "--app-color": "var(--accent)" } }, icon("rocket")),
          h(
            "div",
            { class: "grow" },
            h("h4", { style: { fontSize: "13px", fontWeight: 650 } }, "Prefer writing files by hand?"),
            h(
              "p",
              { class: "hint" },
              "Any file in /apps can be an app. Drop an index.html into /apps/anything and add a record in the marketplace, or use Publish from the studio.",
            ),
          ),
          h("button", { class: "btn small primary", type: "button", onclick: () => desktop.openApp("studio") }, "Open studio"),
          h("button", { class: "btn small", type: "button", title: "Start in Python", onclick: () => desktop.openApp("studio", { lang: "python" }) }, icon("python"), "Python"),
        ),
      ),
    );
  }

  /**
   * Flatten an installed app (or a freshly downloaded tree) into one
   * self-contained index.html and register it as its own app.
   */
  async function installSingleFile({ name, files, entry, description, color, icon, source }) {
    const result = await bundleApp(files, entry);
    const singleName = `${name} — single file`;
    const record = await installApp({
      desktop,
      name: singleName,
      language: "html",
      files: { "index.html": result.html },
      entry: "index.html",
      baseDir: "",
      warnings: result.missing.length ? [`${result.missing.length} file(s) were missing while flattening: ${result.missing.slice(0, 3).join(", ")}`] : [],
      description: `${description || name} · flattened from ${result.inlined} files`,
      color,
      icon,
      source,
    });
    return { record, result };
  }

  /* ----------------------------------------------------------- installed --- */
  function renderInstalled() {
    const host = h("div", {});
    const list = h("div", { class: "installed-list" });

    (async () => {
      const apps = await listApps();
      const usage = await desktop.storageSummary();
      if (!apps.length) {
        list.append(
          h(
            "div",
            { class: "empty-state" },
            icon("marketplace"),
            h("div", {}, "No apps installed yet"),
            h("button", { class: "btn small", type: "button", onclick: () => { tab = "import"; render(); } }, "Import a repository"),
          ),
        );
        return;
      }
      list.replaceChildren(
        ...apps.map((app) =>
          h(
            "div",
            { class: "installed-item" },
            h("span", { class: "app-icon", style: { "--app-color": app.color || "var(--accent)" } }, app.glyph ? h("span", { class: "glyph" }, app.glyph) : icon(app.icon || "cube")),
            h(
              "div",
              { class: "meta" },
              h("b", {}, app.name),
              h("span", {}, `${app.language} · ${app.entry} · ${formatBytes(app.size || 0)} · ${relativeTime(app.installedAt)}`),
            ),
            h(
              "button",
              { class: "btn small", type: "button", onclick: () => desktop.openApp(app.id) },
              "Open",
            ),
            h(
              "button",
              {
                class: "icon-btn",
                type: "button",
                title: "More",
                onclick: (event) => showAppMenu(event, app),
              },
              icon("dots"),
            ),
          ),
        ),
      );
    })();

    function showAppMenu(event, app) {
      showMenu(event.clientX, event.clientY, [
        { label: "Open", icon: "external", onClick: () => desktop.openApp(app.id) },
        {
          label: "Edit source",
          icon: "editor",
          onClick: async () => {
            const files = await readAppFiles(app.id);
            const entry = files[app.entry] ?? Object.values(files)[0] ?? "";
            desktop.openApp("editor", { path: `/apps/${app.id}/${app.entry}`, content: entry });
          },
        },
        {
          label: "Flatten to one file",
          icon: "bundle",
          onClick: async () => {
            const files = await readAppFiles(app.id);
            desktop.toasts.info("Flattening…", app.name);
            try {
              const { record, result } = await installSingleFile({
                name: app.name.replace(/ — single file$/, ""),
                files,
                entry: app.entry,
                description: app.description,
                color: app.color,
                icon: app.icon,
                source: app.source,
              });
              desktop.toasts.success(
                "Installed as one file",
                `${result.inlined} files → ${formatBytes(result.bytes)}${result.missing.length ? ` · ${result.missing.length} missing` : ""}`,
                { actions: [{ label: "Open", onClick: () => desktop.openApp(record.id) }] },
              );
              render();
            } catch (error) {
              desktop.toasts.error("Could not flatten", error.message);
            }
          },
        },
        { label: "Details", icon: "info", onClick: () => desktop.toasts.info(app.name, app.source?.url || `Installed ${relativeTime(app.installedAt)}`) },
        { separator: true },
        {
          label: "Uninstall",
          icon: "trash",
          danger: true,
          onClick: async () => {
            if (!window.confirm(`Uninstall “${app.name}”? Its files will be deleted.`)) return;
            await uninstallApp(desktop, app.id);
            desktop.toasts.info("Uninstalled", app.name);
            render();
          },
        },
      ]);
    }

    host.append(
      h(
        "div",
        { class: "market-hero" },
        h("h2", {}, "Installed apps"),
        h("p", {}, "Everything here lives in /apps inside your virtual filesystem."),
      ),
      h(
        "div",
        { class: "stat-grid" },
        h("div", { class: "stat" }, h("div", { class: "k" }, "Applications"), h("div", { class: "v" }, String(desktop.installedApps.length))),
        h("div", { class: "stat" }, h("div", { class: "k" }, "Storage used"), h("div", { class: "v" }, usage?.label || "—")),
        h("div", { class: "stat" }, h("div", { class: "k" }, "Files"), h("div", { class: "v" }, String(usage?.count ?? "—"))),
      ),
      list,
      h(
        "div",
        { class: "card", style: { marginTop: "18px" } },
        h(
          "div",
          { class: "row", style: { gap: "10px" } },
          icon("folderPlus"),
          h(
            "div",
            { class: "grow" },
            h("div", { style: { fontSize: "12.5px", fontWeight: 600 } }, "Add a folder full of files"),
            h("div", { class: "hint" }, "Use Files → Upload to drop a zip you unpacked, then Publish it from the studio."),
          ),
          h("button", { class: "btn small", type: "button", onclick: () => desktop.openApp("files", { path: "/apps" }) }, "Open /apps"),
        ),
      ),
    );
    return host;
  }

  render();
  return () => {};
}

export function languageColor(id) {
  return LANGUAGES.find((language) => language.id === id)?.color || "#a855f7";
}

export function languageIcon(id) {
  switch (id) {
    case "python":
      return "python";
    case "html":
    case "bundle":
      return "browser";
    case "markdown":
      return "notes";
    case "lua":
    case "luau":
      return "cube";
    default:
      return "studio";
  }
}
