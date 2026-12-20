/**
 * Terminal — a small shell over the virtual filesystem with app launching,
 * runtime one-liners and marketplace installs.
 */
import { h, formatBytes } from "../core/dom.js";
import { icon } from "../core/icons.js";
import * as fs from "../core/fs.js";
import { getAccount, getSettings, saveSettings } from "../core/store.js";
import { APPS } from "./registry.js";
import { runSource } from "./runtimes/index.js";

/** The wordmark: a DOM banner instead of ASCII art, so it always lands crisp. */
function bannerEl(compact = false) {
  return h(
    "div",
    { class: compact ? "term-banner compact" : "term-banner" },
    h("div", { class: "term-wordmark" }, "VELTRION OS"),
    h("div", { class: "term-meta" }, "neon kernel 1.0 · vsh 1.0 · virtual fs"),
  );
}


/* ------------------------------------------------------------- parsing --- */
function tokenize(line) {
  const tokens = [];
  let current = "";
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === " " || char === "\t") {
      if (current) tokens.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (current) tokens.push(current);
  return tokens;
}

export function mount({ body, desktop, win }) {
  const account = getAccount();
  const settings = getSettings();
  const username = account?.username || "user";
  const home = `/home/${username}`;
  let cwd = home;
  const history = [];
  let historyIndex = -1;

  const output = h("div", { class: "terminal-out" });
  const ps1 = h("span", { class: "ps1" }, `${username}@veltrion ${shortPath(cwd)} $`);
  const input = h("input", {
    type: "text",
    spellcheck: "false",
    autocomplete: "off",
    "aria-label": "Command",
  });
  const form = h("form", { class: "terminal-form", onsubmit: (event) => event.preventDefault() }, ps1, input);
  body.append(h("div", { class: "terminal" }, output, form));

  function shortPath(path) {
    if (path === home) return "~";
    if (path.startsWith(home + "/")) return "~" + path.slice(home.length);
    return path;
  }

  function write(text, className = "") {
    const line = h("div", { class: `line ${className}` }, text);
    output.append(line);
    output.scrollTop = output.scrollHeight;
    return line;
  }

  function writeRaw(node) {
    const line = h("div", { class: "line" }, node);
    output.append(line);
    output.scrollTop = output.scrollHeight;
  }

  function resolve(path) {
    if (!path) return cwd;
    if (path === "~") return home;
    if (path.startsWith("~/")) return fs.normalize(home + "/" + path.slice(2));
    if (path.startsWith("/")) return fs.normalize(path);
    return fs.joinPath(cwd, path);
  }

  /* ------------------------------------------------------------ commands --- */
  const commands = {
    help() {
      write("Veltrion shell · available commands", "accent");
      const rows = [
        ["ls [path]", "list a folder"],
        ["cd <path>", "change directory"],
        ["pwd", "print working directory"],
        ["cat <file>", "print a file"],
        ["ai <prompt>", "ask Qwen 3 0.6B, on this device"],
        ["write <file> <text>", "create or overwrite a file"],
        ["mkdir <dir>", "create a folder"],
        ["rm <path>", "delete a file or folder"],
        ["mv <a> <b>", "move / rename"],
        ["cp <a> <b>", "copy"],
        ["tree [path]", "show the tree"],
        ["open <app|path>", "launch an app or file"],
        ["apps", "list installed apps"],
        ["run <file>", "execute a script (py/lua/luau/js/md)"],
        ["py <code>", "run a Python one-liner"],
        ["lua <code>", "run a Lua one-liner"],
        ["install <owner/repo>", "import a GitHub repo as an app"],
        ["theme <id>", "switch accent (violet|cyan|magenta|lime|amber|ice)"],
        ["wallpaper <id>", "switch wallpaper"],
        ["wisp [url]", "show or set the browser relay"],
        ["ps", "list open windows"],
        ["neofetch", "system information"],
        ["whoami / date / clear", "the essentials"],
      ];
      for (const [command, description] of rows) {
        writeRaw(h("span", {}, h("span", { class: "cmd" }, command.padEnd(22, " ")), h("span", { class: "dim" }, description)));
      }
    },

    async ls(args) {
      const target = resolve(args[0]);
      const record = await fs.stat(target);
      if (!record) return write(`ls: ${target}: no such file or directory`, "err");
      if (record.type === "file") return write(record.name);
      const entries = await fs.list(target);
      if (!entries.length) return write("(empty)", "dim");
      const line = [];
      for (const entry of entries) {
        line.push(
          h(
            "span",
            { style: { color: entry.type === "dir" ? "var(--accent)" : "#c9cef2", marginRight: "18px" } },
            entry.name + (entry.type === "dir" ? "/" : ""),
          ),
        );
      }
      writeRaw(h("span", {}, line));
    },

    async cd(args) {
      const target = resolve(args[0] || home);
      const record = await fs.stat(target);
      if (!record || record.type !== "dir") return write(`cd: ${target}: not a directory`, "err");
      cwd = target;
      ps1.textContent = `${username}@veltrion ${shortPath(cwd)} $`;
    },

    pwd() {
      write(cwd);
    },

    async cat(args) {
      if (!args[0]) return write("usage: cat <file>", "err");
      const target = resolve(args[0]);
      try {
        write(await fs.readText(target));
      } catch (error) {
        write(`cat: ${error.message}`, "err");
      }
    },

    async writeCmd(args) {
      const [file, ...rest] = args;
      if (!file) return write("usage: write <file> <text>", "err");
      await fs.writeFile(resolve(file), rest.join(" "));
      write(`wrote ${resolve(file)}`, "ok");
    },

    async mkdir(args) {
      if (!args[0]) return write("usage: mkdir <dir>", "err");
      await fs.mkdir(resolve(args[0]));
    },

    async touch(args) {
      if (!args[0]) return write("usage: touch <file>", "err");
      if (!(await fs.exists(resolve(args[0])))) await fs.writeFile(resolve(args[0]), "");
    },

    async rm(args) {
      if (!args[0]) return write("usage: rm <path>", "err");
      await fs.remove(resolve(args[0]));
      write(`removed ${resolve(args[0])}`, "ok");
    },

    async mv(args) {
      if (args.length < 2) return write("usage: mv <from> <to>", "err");
      await fs.rename(resolve(args[0]), resolve(args[1]));
    },

    async cp(args) {
      if (args.length < 2) return write("usage: cp <from> <to>", "err");
      await fs.copy(resolve(args[0]), resolve(args[1]));
    },

    async tree(args) {
      const root = resolve(args[0]);
      const walk = async (path, prefix = "") => {
        const entries = await fs.list(path);
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          const last = i === entries.length - 1;
          writeRaw(
            h(
              "span",
              {},
              h("span", { class: "dim" }, prefix + (last ? "└─ " : "├─ ")),
              h("span", { style: { color: entry.type === "dir" ? "var(--accent)" : "#c9cef2" } }, entry.name + (entry.type === "dir" ? "/" : "")),
            ),
          );
          if (entry.type === "dir") await walk(entry.path, prefix + (last ? "   " : "│  "));
        }
      };
      write(root, "accent");
      await walk(root);
    },

    async open(args) {
      const target = args[0];
      if (!target) return write("usage: open <app|path>", "err");
      const app = APPS.find((item) => item.id === target || item.name.toLowerCase() === target.toLowerCase());
      if (app) {
        desktop.openApp(app.id);
        return write(`launching ${app.name}…`, "ok");
      }
      const path = resolve(target);
      if (await fs.exists(path)) {
        desktop.openPath(path);
        return write(`opening ${path}…`, "ok");
      }
      write(`open: nothing called “${target}”`, "err");
    },

    async apps() {
      for (const app of APPS) writeRaw(h("span", {}, h("span", { class: "cmd" }, app.id.padEnd(14)), h("span", { class: "dim" }, app.description)));
      const installed = desktop.installedApps || [];
      if (installed.length) {
        write("installed:", "accent");
        for (const app of installed) writeRaw(h("span", {}, h("span", { class: "cmd" }, app.id.padEnd(14)), h("span", { class: "dim" }, `${app.name} · ${app.language}`)));
      }
    },

    async run(args) {
      if (!args[0]) return write("usage: run <file>", "err");
      const path = resolve(args[0]);
      const ext = fs.extensionOf(path);
      const lang = { py: "python", lua: "lua", luau: "luau", js: "js", mjs: "js", md: "markdown" }[ext];
      if (!lang) return write(`run: no runtime for .${ext}`, "err");
      write(`running ${path} (${lang})…`, "dim");
      const code = await fs.readText(path);
      await runSource({
        lang,
        code,
        username,
        onOutput: (text, kind) => write(text.replace(/\n$/, ""), kind === "err" ? "err" : ""),
        onPreview: (doc) => {
          const blob = new Blob([doc], { type: "text/html" });
          const url = URL.createObjectURL(blob);
          window.open(url, "_blank");
        },
      });
      write("done", "ok");
    },

    async py(args) {
      if (!args.length) return write("usage: py <code>", "err");
      await runSource({
        lang: "python",
        code: args.join(" "),
        onOutput: (text, kind) => write(text.replace(/\n$/, ""), kind === "err" ? "err" : ""),
      });
    },

    async lua(args) {
      if (!args.length) return write("usage: lua <code>", "err");
      await runSource({
        lang: "lua",
        code: args.join(" "),
        onOutput: (text, kind) => write(text.replace(/\n$/, ""), kind === "err" ? "err" : ""),
      });
    },

    async install(args) {
      if (!args[0]) return write("usage: install <owner/repo>", "err");
      write(`fetching ${args[0]}…`, "dim");
      try {
        const { downloadRepo, detectEntry } = await import("./marketplace/github.js");
        const { installApp } = await import("./marketplace/install.js");
        const { parseRepoInput } = await import("./marketplace/github.js");
        const parsed = parseRepoInput(args[0]);
        const { files, meta } = await downloadRepo({
          ...parsed,
          onProgress: (event) => {
            if (event.stage === "files" && event.done % 5 === 0) write(event.message, "dim");
          },
        });
        const detected = detectEntry(files);
        const record = await installApp({
          desktop,
          name: meta.repo,
          language: detected.language,
          files,
          entry: detected.entry,
          description: meta.description || "",
          source: { type: "github", owner: meta.owner, repo: meta.repo, branch: meta.branch, url: meta.htmlUrl },
        });
        write(`installed ${record.name} (${Object.keys(files).length} files) — run “open ${record.id}”`, "ok");
      } catch (error) {
        write(`install failed: ${error.message}`, "err");
      }
    },

    theme(args) {
      const themes = ["violet", "cyan", "magenta", "lime", "amber", "ice"];
      if (!args[0]) return write(`themes: ${themes.join(", ")}`, "dim");
      if (!themes.includes(args[0])) return write("unknown theme", "err");
      saveSettings({ theme: args[0] });
      write(`accent set to ${args[0]}`, "ok");
    },

    wallpaper(args) {
      const walls = ["aurora", "nebula", "grid", "prism", "circuit", "monolith"];
      if (!args[0]) return write(`wallpapers: ${walls.join(", ")}`, "dim");
      if (!walls.includes(args[0])) return write("unknown wallpaper", "err");
      saveSettings({ wallpaper: args[0] });
      write(`wallpaper set to ${args[0]}`, "ok");
    },

    wisp(args) {
      const current = getSettings().wispUrl;
      if (!args[0]) return write(`relay: ${current}`, "dim");
      saveSettings({ wispUrl: args[0] });
      write(`relay set to ${args[0]}`, "ok");
    },

    ps() {
      const list = desktop.wm.list();
      if (!list.length) return write("no windows open", "dim");
      writeRaw(h("span", {}, h("span", { class: "dim" }, "PID   APP".padEnd(28)), h("span", { class: "dim" }, "TITLE")));
      list.forEach((item, index) =>
        writeRaw(
          h(
            "span",
            {},
            h("span", { class: "cmd" }, String(index + 1).padEnd(6)),
            h("span", {}, item.key.padEnd(22)),
            h("span", { class: "dim" }, item.title),
          ),
        ),
      );
    },

    kill(args) {
      const index = Number(args[0]) - 1;
      const win = desktop.wm.list()[index];
      if (!win) return write("no such pid", "err");
      win.close();
      write(`terminated ${win.title}`, "ok");
    },

    whoami() {
      write(`${username} · ${account?.displayName || username}`);
    },

    date() {
      write(new Date().toString());
    },

    clear() {
      output.replaceChildren();
    },

    history() {
      history.forEach((line, index) => write(`${String(index + 1).padStart(3)}  ${line}`));
    },

    /**
     * `ai <prompt>` — the same on-device model the AI app uses, streamed into
     * the scrollback. The model lives in a module-level cache, so a second
     * prompt in the same session does not re-download anything.
     */
    async ai(args) {
      const prompt = args.join(" ").trim();
      if (!prompt) {
        write("usage: ai <prompt>", "dim");
        write("Qwen 3 0.6B runs locally; the first call downloads ~400 MB of weights.", "dim");
        return;
      }
      const [{ detectDevices, preferredDevice, loadEngine, streamChat, loadedEngine }, { finalText, visibleWhileStreaming }, { readAiPrefs }] =
        await Promise.all([
          import("../core/ai/runtime.js"),
          import("../core/ai/think.js"),
          import("../core/ai/store.js"),
        ]);
      const prefs = readAiPrefs();
      let engine = loadedEngine(prefs.modelId);
      const status = write("loading the model…", "dim");
      try {
        if (!engine) {
          const devices = await detectDevices();
          engine = await loadEngine({
            modelId: prefs.modelId,
            device: preferredDevice(devices),
            onProgress: (event) => {
              const mb = event.totalBytes ? `${Math.round(event.percent)}% · ${formatBytes(event.loadedBytes)} of ${formatBytes(event.totalBytes)}` : "";
              status.textContent = `${event.phase === "ready" ? "ready" : "downloading"} ${mb} ${event.detail ? "· " + String(event.detail).split("/").pop().slice(0, 28) : ""}`.trim();
            },
          });
        }
        status.textContent = `Veltrion AI · ${engine.model.label} on ${engine.device.toUpperCase()}`;
        status.className = "line accent";
        const line = write("", "ai-stream");
        let raw = "";
        await streamChat({
          engine,
          messages: [
            { role: "system", content: "You are Veltrion, the assistant inside VeltrionOS. Answer in at most six lines of plain text. No markdown headings." },
            { role: "user", content: prompt },
          ],
          maxTokens: 320,
          temperature: prefs.temperature,
          onToken: (fragment) => {
            raw += fragment;
            line.textContent = visibleWhileStreaming(raw);
            output.scrollTop = output.scrollHeight;
          },
          onDone: () => {
            line.textContent = finalText(raw) || "(empty reply)";
          },
        });
      } catch (error) {
        status.textContent = `ai: ${String(error?.message || error).slice(0, 200)}`;
        status.className = "line err";
      }
    },

    async neofetch() {
      const usage = await fs.usage();
      writeRaw(bannerEl(true));
      const rows = [
        ["user", `${username}@veltrion`],
        ["os", "Veltrion OS 1.0 (neon kernel)"],
        ["shell", "vsh 1.0"],
        ["wm", "veltrion-wm"],
        ["theme", getSettings().theme],
        ["wallpaper", getSettings().wallpaper],
        ["windows", String(desktop.wm.list().length)],
        ["apps", `${APP_COUNT()} installed`],
        ["storage", `${usage.label} · ${usage.count} files`],
        ["runtime", navigator.userAgent.includes("Firefox") ? "firefox" : navigator.userAgent.includes("Safari") && !navigator.userAgent.includes("Chrome") ? "safari" : "chromium"],
        ["cores", String(navigator.hardwareConcurrency || "?")],
      ];
      for (const [key, value] of rows) {
        writeRaw(h("span", {}, h("span", { class: "accent" }, key.padEnd(12)), h("span", {}, value)));
      }
    },
  };

  commands.write = commands.writeCmd;
  commands["cat"] = commands.cat;
  commands.ll = commands.ls;
  commands.dir = commands.ls;

  function APP_COUNT() {
    return (desktop.installedApps || []).length;
  }

  /* --------------------------------------------------------------- loop --- */
  async function submit(line) {
    const trimmed = line.trim();
    writeRaw(
      h(
        "span",
        {},
        h("span", { class: "prompt-user" }, `${username}@veltrion`),
        h("span", { class: "dim" }, ` ${shortPath(cwd)} `),
        h("span", { class: "accent" }, "$ "),
        h("span", {}, trimmed),
      ),
    );
    if (!trimmed) return;
    history.push(trimmed);
    historyIndex = history.length;

    // support `echo text > file`
    const redirect = trimmed.match(/^([^>]+)>\s*(\S+)$/);
    if (redirect) {
      const text = redirect[1].replace(/^echo\s+/, "").replace(/^["']|["']$/g, "");
      await fs.writeFile(resolve(redirect[2]), text);
      return write(`wrote ${resolve(redirect[2])}`, "ok");
    }

    const [command, ...args] = tokenize(trimmed);
    const handler = commands[command] || commands[command === "mkdir" ? "mkdir" : command];
    if (!handler) {
      write(`vsh: command not found: ${command} — type “help”`, "err");
      return;
    }
    try {
      await handler(args);
    } catch (error) {
      write(`${command}: ${error.message}`, "err");
    }
  }

  form.addEventListener("submit", async () => {
    const line = input.value;
    input.value = "";
    await submit(line);
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowUp") {
      event.preventDefault();
      historyIndex = Math.max(0, historyIndex - 1);
      input.value = history[historyIndex] || "";
      setTimeout(() => input.setSelectionRange(input.value.length, input.value.length));
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      historyIndex = Math.min(history.length, historyIndex + 1);
      input.value = history[historyIndex] || "";
    }
    if (event.key === "l" && event.ctrlKey) {
      event.preventDefault();
      commands.clear();
    }
  });

  writeRaw(
    h(
      "div",
      { style: { marginBottom: "8px" } },
      bannerEl(),
      h("div", { class: "dim" }, "Veltrion OS 1.0 · neon kernel · type “help” for commands"),
      h("div", { class: "dim" }, `home: ${home} · storage: ${formatBytes(0)} free to grow`),
    ),
  );
  commands.neofetch();

  setTimeout(() => input.focus(), 120);
  win.body.addEventListener("click", (event) => {
    if (!event.target.closest("a, button")) input.focus();
  });

  return () => {};
}
