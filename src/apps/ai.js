/**
 * Veltrion AI — an assistant that runs in the tab.
 *
 * The model is Qwen 3 0.6B (4-bit ONNX) on WebGPU when the GPU exposes FP16, and
 * on WASM when it does not; SmolLM2 135M is the fallback for machines that
 * cannot hold either. Nothing is sent anywhere: the weights come down once from
 * Hugging Face, and every token after that is produced locally.
 *
 * The runtime is ported from the user's own BiteSizedUtilities, which is where
 * the working Vitelity of this stack — vendored ORT wasm, single-threaded WASM
 * without COOP/COEP, thinking-scrubbed Qwen output — was worked out first.
 */
import { h } from "../core/dom.js";
import { icon } from "../core/icons.js";
import * as fs from "../core/fs.js";
import { renderMarkdown } from "./runtimes/markdown.js";
import { AI_MODELS, PERSONAS, VISION_MODELS, modelById, sizeLabel, visionModelById } from "../core/ai/models.js";
import { formatBytes } from "../core/dom.js";
import {
  detectDevices,
  preferredDevice,
  loadEngine,
  loadedEngine,
  streamChat,
  fitConversation,
  inspectModel,
  runtimeInfo,
  loadVisionEngine,
  loadedVisionEngine,
  streamVision,
} from "../core/ai/runtime.js";
import { groundQuery, forgetIndex } from "../core/ai/context.js";
import { finalText, stillThinking, visibleWhileStreaming } from "../core/ai/think.js";
import {
  readAiPrefs,
  writeAiPrefs,
  readChat,
  writeChat,
  clearChat,
  weightCacheReport,
  clearWeights,
} from "../core/ai/store.js";

const SUGGESTIONS = [
  "Explain WebGPU in two sentences.",
  "Write a regex that matches an email address, and explain it.",
  "Give me a 20-minute plan to learn the blues scale on guitar.",
  "Rewrite this sentence so it is shorter: The reason that the build failed was because of the fact that a lockfile was out of date.",
];

export function mount({ body, desktop, args = {} }) {
  let prefs = readAiPrefs();
  let messages = readChat();
  let engine = loadedEngine(prefs.modelId);
  let capabilities = null;
  let busy = false;
  let loading = false;
  let controller = null;
  let progress = { phase: "idle", percent: 0, detail: "" };
  let attach = null;
  let visionEngine = loadedVisionEngine(prefs.visionId);
  let visionProgress = { phase: "idle", percent: 0, detail: "" };

  /* ------------------------------------------------------------- shell --- */
  const statusText = h("span", { class: "ai-status-text" }, "checking this machine…");
  const statusDot = h("span", { class: "ai-dot" });
  const modelLabel = h("b", {}, modelById(prefs.modelId).label);
  const modelMeta = h("span", { class: "ai-model-meta" }, "");
  const deviceBadge = h("span", { class: "ai-badge" }, "probing…");

  const modelButton = h(
    "button",
    { class: "ai-model", type: "button", title: "Choose a model", onclick: () => togglePanel() },
    icon("psychology"),
    h("span", { class: "ai-model-text" }, modelLabel, modelMeta),
    icon("chevronDown", { class: "ai-chevron" }),
  );

  const bannerTitle = h("b", {}, "Qwen 3 0.6B runs on this device");
  const loadButton = h(
    "button",
    { class: "btn primary small ai-load", type: "button", onclick: () => ensureEngine().catch(() => {}) },
    icon("rocket"),
    "Load model",
  );
  const stopButton = h(
    "button",
    { class: "btn small ai-stop", type: "button", hidden: true, onclick: () => stop() },
    icon("pause"),
    "Stop",
  );
  const progressFill = h("i", {});
  const progressBar = h("div", { class: "ai-progress", hidden: true }, progressFill);
  const progressText = h("span", { class: "ai-progress-text" }, "");

  const banner = h(
    "div",
    { class: "ai-banner" },
    h("div", { class: "ai-banner-icon" }, icon("psychology")),
    h(
      "div",
      { class: "ai-banner-body" },
      bannerTitle,
      h(
        "p",
        {},
        "The engine is local. The first load downloads the weights from Hugging Face once — after that the model answers offline, and nothing you type leaves the tab.",
      ),
      h("div", { class: "ai-banner-row" }, loadButton, progressBar, progressText),
    ),
    h("button", { class: "ai-banner-close", type: "button", title: "Hide", onclick: () => banner.remove() }, icon("close")),
  );

  const thread = h("div", { class: "ai-thread" });
  const panel = h("aside", { class: "ai-panel", hidden: true });

  const input = h("textarea", {
    class: "ai-input",
    rows: "1",
    placeholder: "Ask Veltrion anything…  (Enter to send, Shift+Enter for a new line)",
    "aria-label": "Message",
  });
  const sendButton = h(
    "button",
    { class: "btn primary ai-send", type: "button", onclick: () => send() },
    icon("send"),
    "Send",
  );
  const attachChip = h("button", { class: "ai-chip ai-attach", type: "button", title: "Attach a file or an image from the filesystem", onclick: () => openFilePicker() }, icon("file"), "Attach");
  const groundChip = h(
    "button",
    {
      class: `ai-chip ai-ground${prefs.grounding ? " is-on" : ""}`,
      type: "button",
      title: "Let the assistant read files from your home folder",
      "aria-pressed": String(Boolean(prefs.grounding)),
      onclick: () => {
        savePrefs({ grounding: !prefs.grounding });
        groundChip.classList.toggle("is-on", prefs.grounding);
        groundChip.setAttribute("aria-pressed", String(Boolean(prefs.grounding)));
        groundChip.replaceChildren(icon(prefs.grounding ? "check" : "folder"), prefs.grounding ? "My files" : "My files off");
      },
    },
    icon(prefs.grounding ? "check" : "folder"),
    "My files",
  );

  const personaSelect = h(
    "select",
    { class: "ai-select", "aria-label": "Persona", onchange: () => savePrefs({ personaId: personaSelect.value }) },
    ...PERSONAS.map((persona) => h("option", { value: persona.id }, persona.label)),
  );
  const tempRange = h("input", {
    class: "ai-range",
    type: "range",
    min: "0",
    max: "1.4",
    step: "0.1",
    "aria-label": "Temperature",
    oninput: () => {
      const value = Number(tempRange.value);
      tempLabel.textContent = value.toFixed(1);
      savePrefs({ temperature: value });
    },
  });
  const tempLabel = h("span", { class: "ai-temp" }, prefs.temperature.toFixed(1));

  const attachPreview = h("div", { class: "ai-attach-preview", hidden: true });

  const newChatButton = h("button", { class: "btn ghost small", type: "button", onclick: () => newChat() }, icon("plus"), "New chat");
  const saveButton = h("button", { class: "btn ghost small", type: "button", onclick: () => saveTranscript() }, icon("download"), "Save");

  const root = h(
    "div",
    { class: "ai-app" },
    h(
      "div",
      { class: "ai-bar" },
      modelButton,
      deviceBadge,
      h("span", { class: "ai-status" }, statusDot, statusText),
      h("span", { class: "ai-spacer" }),
      stopButton,
      newChatButton,
      saveButton,
      h("button", { class: "icon-btn", type: "button", title: "Models and storage", onclick: () => togglePanel(true) }, icon("settings")),
    ),
    h("div", { class: "ai-body" }, h("main", { class: "ai-main" }, banner, thread), panel),
    h(
      "div",
      { class: "ai-composer" },
      attachPreview,
      h("div", { class: "ai-compose-box" }, input),
      h(
        "div",
        { class: "ai-compose-row" },
        personaSelect,
        h("span", { class: "ai-temp-wrap" }, icon("brightness"), "creativity", tempRange, tempLabel),
        attachChip,
        groundChip,
        h("span", { class: "ai-spacer" }),
        sendButton,
      ),
    ),
  );
  body.append(root);

  personaSelect.value = prefs.personaId;
  tempRange.value = String(prefs.temperature);
  paintModel();
  renderThread();

  /* ------------------------------------------------------------ status --- */
  function paintModel() {
    const model = modelById(prefs.modelId);
    modelLabel.textContent = model.label;
    modelMeta.textContent = ` · ${sizeLabel(model, engine?.device || "webgpu")}`;
    deviceBadge.textContent = engine ? `${engine.device.toUpperCase()} · ${engine.dtype}` : "not loaded";
    deviceBadge.classList.toggle("is-live", Boolean(engine));
    if (engine) {
      setStatus("ready", `ready · ${model.label} on ${engine.device.toUpperCase()}`);
      banner.hidden = true;
    } else if (progress.phase === "downloading" || progress.phase === "loading") {
      setStatus("busy", progress.detail ? `downloading ${shortFile(progress.detail)}` : "loading…");
    } else {
      setStatus("idle", `${model.label} is not loaded yet`);
    }
    loadButton.textContent = "";
    loadButton.append(icon("rocket"), engine ? "Reload" : `Load ${model.label}`);
    sendButton.disabled = busy;
    stopButton.hidden = !busy;
  }

  function setStatus(kind, text) {
    statusDot.dataset.state = kind;
    statusText.textContent = text;
  }

  function shortFile(file) {
    const name = String(file).split("/").pop() || "";
    const percent = Math.round(progress.percent);
    return `${name.slice(0, 34)} · ${percent}%`;
  }

  function savePrefs(patch) {
    prefs = writeAiPrefs(patch);
  }

  /* ------------------------------------------------------------ models --- */
  function togglePanel(force) {
    const show = force ?? panel.hidden;
    panel.hidden = !show;
    if (show) renderPanel();
  }

  function renderPanel() {
    const model = modelById(prefs.modelId);
    const cacheRow = h("div", { class: "ai-cache" }, "Reading the browser cache…");
    panel.replaceChildren(
      h("div", { class: "ai-panel-head" }, h("b", {}, "Models"), h("button", { class: "icon-btn", type: "button", title: "Close", onclick: () => togglePanel(false) }, icon("close"))),
      ...AI_MODELS.map((entry) =>
        h(
          "button",
          {
            class: `ai-model-card${entry.id === prefs.modelId ? " is-active" : ""}`,
            type: "button",
            onclick: () => {
              savePrefs({ modelId: entry.id });
              engine = loadedEngine(entry.id);
              progress = { phase: "idle", percent: 0, detail: "" };
              banner.hidden = Boolean(engine);
              paintModel();
              renderPanel();
            },
          },
          h("div", { class: "ai-model-card-top" }, h("b", {}, entry.label), h("span", { class: "ai-badge is-quiet" }, entry.badge)),
          h("p", {}, entry.note),
          h("div", { class: "ai-model-card-foot" },
            h("span", {}, `${entry.params} params · ${entry.licence}`),
            h("span", {}, sizeLabel(entry, capabilities?.webgpu ? "webgpu" : "wasm")),
          ),
        ),
      ),
      h("div", { class: "ai-panel-section" },
        h("h4", {}, "Vision"),
        h("p", { class: "ai-panel-sub" }, "Loaded the first time you attach a picture — a separate model, because three ONNX subgraphs are too much to keep resident for text."),
        ...VISION_MODELS.map((entry) =>
          h(
            "button",
            {
              class: `ai-model-card is-vision${entry.id === prefs.visionId ? " is-active" : ""}`,
              type: "button",
              onclick: () => {
                savePrefs({ visionId: entry.id });
                visionEngine = loadedVisionEngine(entry.id);
                renderPanel();
              },
            },
            h("div", { class: "ai-model-card-top" }, h("b", {}, entry.label), h("span", { class: "ai-badge is-quiet" }, entry.badge)),
            h("p", {}, entry.note),
            h("div", { class: "ai-model-card-foot" },
              h("span", {}, `${entry.params} params · ${entry.licence}`),
              h("span", {}, sizeLabel(entry, capabilities?.webgpu ? "webgpu" : "wasm")),
            ),
          ),
        ),
      ),
      h("div", { class: "ai-panel-section" },
        h("h4", {}, "This machine"),
        h("dl", { class: "ai-facts" },
          fact("GPU", capabilities ? (capabilities.webgpu ? `WebGPU${capabilities.f16 ? " · FP16" : ""}` : "none (WASM)" ) : "…"),
          fact("Threads", capabilities ? (capabilities.threads ? "multi-threaded" : "single (no COOP/COEP)") : "…"),
          fact("Cores", capabilities ? String(capabilities.cores || "?") : "…"),
          fact("Memory", capabilities?.memoryGB ? `${capabilities.memoryGB} GB reported` : "not reported"),
          fact("Storage quota", capabilities?.storageGB ? `${capabilities.storageGB.toFixed(1)} GB` : "…"),
          fact("Engine", runtimeInfo().source || "…"),
        ),
      ),
      h("div", { class: "ai-panel-section" }, h("h4", {}, "Downloaded weights"), cacheRow, h("button", { class: "btn small danger", type: "button", onclick: () => forgetWeights() }, icon("trash"), "Clear downloaded weights")),
    );
    inspectModel(model)
      .then((facts) => {
        if (!facts.reachable) return;
        const line = panel.querySelector(".ai-panel-head + .ai-model-card .ai-model-card-foot span:last-child");
        if (!line) return;
        if (facts.exists && facts.bytes) {
          line.textContent = `${formatBytes(facts.bytes)} measured`;
          line.classList.add("is-measured");
        } else if (!facts.exists) {
          line.textContent = "not on Hugging Face?";
        }
      })
      .catch(() => {});

    weightCacheReport().then((report) => {
      if (!report.supported) {
        cacheRow.textContent = "This browser has no Cache Storage to inspect.";
        return;
      }
      if (!report.entries.length) {
        cacheRow.textContent = `Nothing cached yet · ${model.label} will download ${sizeLabel(model, engine?.device || "webgpu")} on first load.`;
        return;
      }
      const files = report.entries.reduce((sum, entry) => sum + entry.files, 0);
      cacheRow.textContent = `${files} file(s) · ${report.bytes ? formatBytes(report.bytes) : "size not reported"} in ${report.entries.map((entry) => entry.name).join(", ")}`;
    });
  }

  function fact(label, value) {
    return h("div", {}, h("dt", {}, label), h("dd", {}, value));
  }

  async function forgetWeights() {
    const removed = await clearWeights();
    engine = null;
    visionEngine = null;
    desktop.toasts?.success("Weights cleared", removed ? `${removed} cache bucket(s) removed.` : "Nothing was cached.");
    paintModel();
    renderPanel();
  }

  /* --------------------------------------------------------- the chat --- */
  function renderThread() {
    const nodes = [];
    if (!messages.length) nodes.push(renderEmpty());
    nodes.push(...messages.map((message) => bubble(message)));
    thread.replaceChildren(...nodes);
    // An empty thread should show its hero from the top, not scroll past it.
    thread.scrollTop = messages.length ? thread.scrollHeight : 0;
  }

  function renderEmpty() {
    return h(
      "div",
      { class: "ai-empty" },
      h("div", { class: "ai-hero" }, icon("psychology"), h("b", {}, "Veltrion AI"), h("p", {}, `Qwen 3 0.6B, running in this tab. ${capabilities?.webgpu ? "WebGPU is available." : "No GPU — it will use WASM, which is slower."}`)),
      h("div", { class: "ai-suggestions" },
        ...SUGGESTIONS.map((text) =>
          h("button", { class: "ai-suggestion", type: "button", onclick: () => { input.value = text; send(); } }, text),
        ),
      ),
      h("p", { class: "ai-fineprint" }, "Model weights come from huggingface.co on first load. Everything after that is computed here — including the pictures you drop in."),
    );
  }

  function bubble(message) {
    const isUser = message.role === "user";
    const node = h(
      "div",
      { class: `ai-msg ${isUser ? "is-user" : "is-bot"}${message.error ? " is-error" : ""}` },
      h("div", { class: "ai-avatar" }, isUser ? icon("user") : icon("psychology")),
      h("div", { class: "ai-bubble" }),
    );
    const content = node.querySelector(".ai-bubble");
    if (message.thinking) {
      const details = h("details", { class: "ai-thinking" }, h("summary", {}, "Reasoning"));
      details.append(h("pre", {}, message.thinking));
      content.append(details);
    }
    const image = message.image || (message.imageName ? { name: message.imageName, path: message.imagePath } : null);
    if (image) {
      content.append(
        image.dataUrl
          ? h("img", { class: "ai-msg-image", src: image.dataUrl, alt: image.name || "attachment" })
          : h("div", { class: "ai-msg-image is-missing" }, icon("image"), image.name || image.path || "image"),
      );
    }
    const md = h("div", { class: "ai-markdown" });
    const text = message.role === "assistant" ? message.content : message.content;
    md.innerHTML = isUser ? escapeText(text) : renderMarkdown(text || "");
    content.append(md);
    if (!isUser && message.content) {
      content.append(
        h("div", { class: "ai-msg-tools" },
          h("button", { class: "ai-mini", type: "button", title: "Copy", onclick: () => copy(message.content) }, icon("copy")),
          h("button", { class: "ai-mini", type: "button", title: "Regenerate", onclick: () => regenerate(message) }, icon("refresh")),
        ),
      );
    }
    if (!isUser && Array.isArray(message.sources)) paintSources(node, message);
    return node;
  }

  function escapeText(text) {
    return String(text).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]).replace(/\n/g, "<br>");
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      desktop.toasts?.success("Copied", "The reply is on your clipboard.");
    } catch {
      desktop.toasts?.error("Could not copy", "The clipboard refused the write.");
    }
  }

  function systemPrompt() {
    const persona = PERSONAS.find((entry) => entry.id === prefs.personaId) || PERSONAS[0];
    return persona.prompt;
  }

  async function ensureEngine({ announce = true } = {}) {
    if (engine) return engine;
    // Re-entrancy guard of its own: `busy` means a reply is streaming, and the
    // first thing a reply does is ask for the engine.
    if (loading) return null;
    loading = true;
    progress = { phase: "loading", percent: 0, detail: "" };
    banner.hidden = false;
    progressBar.hidden = false;
    progressFill.style.width = "0%";
    progressText.textContent = "Loading the engine…";
    loadButton.disabled = true;
    paintModel();
    try {
      engine = await loadEngine({
        modelId: prefs.modelId,
        device: preferredDevice(capabilities || { webgpu: false }),
        onProgress: (event) => {
          progress = { phase: event.phase, percent: event.percent, detail: event.detail };
          progressFill.style.width = `${Math.max(2, event.percent).toFixed(1)}%`;
          const mb = event.totalBytes ? `${formatBytes(event.loadedBytes)} of ${formatBytes(event.totalBytes)}` : "";
          progressText.textContent =
            event.phase === "ready" ? "Ready." : `${mb || "starting…"}${event.detail ? ` · ${shortFile(event.detail)}` : ""}`;
          paintModel();
        },
      });
      desktop.toasts?.success("Model ready", `${engine.model.label} is loaded on ${engine.device.toUpperCase()}.`);
      progressBar.hidden = true;
      banner.hidden = true;
      return engine;
    } catch (error) {
      progressBar.hidden = true;
      progressText.textContent = "Could not load — the message below says why.";
      progress = { phase: "error", percent: 0, detail: "" };
      // The chat path reports the failure inside the conversation instead, so
      // one failed load does not print the same paragraph twice.
      if (announce) showError(humanError(error));
      throw error;
    } finally {
      loading = false;
      loadButton.disabled = false;
      paintModel();
    }
  }

  /**
   * Load the vision model. Same progress surface as the text engine, because a
   * second download animation nobody watches is worse than a shared one.
   */
  async function ensureVisionEngine({ announce = true } = {}) {
    if (visionEngine) return visionEngine;
    if (loading) return null;
    loading = true;
    const visionModel = visionModelById(prefs.visionId);
    progress = { phase: "loading", percent: 0, detail: "" };
    banner.hidden = false;
    bannerTitle.textContent = `${visionModel.label} is loading`;
    progressBar.hidden = false;
    progressFill.style.width = "0%";
    progressText.textContent = "Loading the vision engine…";
    loadButton.disabled = true;
    try {
      visionEngine = await loadVisionEngine({
        modelId: prefs.visionId,
        device: preferredDevice(capabilities || { webgpu: false }),
        onProgress: (event) => {
          visionProgress = { phase: event.phase, percent: event.percent, detail: event.detail };
          progressFill.style.width = `${Math.max(2, event.percent).toFixed(1)}%`;
          const mb = event.totalBytes ? `${formatBytes(event.loadedBytes)} of ${formatBytes(event.totalBytes)}` : "";
          progressText.textContent =
            event.phase === "ready" ? "Ready." : `${mb || "starting…"}${event.detail ? ` · ${shortFile(event.detail)}` : ""}`;
        },
      });
      desktop.toasts?.success("Vision ready", `${visionEngine.model.label} can look at images now.`);
      progressBar.hidden = true;
      banner.hidden = true;
      return visionEngine;
    } catch (error) {
      progressBar.hidden = true;
      progressText.textContent = "Could not load the vision model — the message below says why.";
      progress = { phase: "error", percent: 0, detail: "" };
      if (announce) showError(humanError(error));
      throw error;
    } finally {
      loading = false;
      loadButton.disabled = false;
      bannerTitle.textContent = `${modelById(prefs.modelId).label} runs on this device`;
      paintModel();
    }
  }

  function showError(text) {
    messages.push({ role: "assistant", content: text, error: true });
    writeConversation();
    renderThread();
  }

  /** Turn a stack trace into something a person can act on. */
  function humanError(error) {
    const text = String(error?.message || error || "unknown error");
    if (/fetch|network|load failed|cors|failed to fetch/i.test(text)) {
      return [
        "**The weights could not be downloaded.**",
        "",
        "The model files live on `huggingface.co`, and this tab could not reach them. That is a network problem, not a Veltrion one:",
        "",
        "- a proxy, firewall or DNS filter blocking `huggingface.co` / `cdn-lfs.huggingface.co`",
        "- an offline tab, or a very flaky connection part-way through",
        "",
        "Try again once the network is back. The download resumes from the browser cache rather than starting over.",
        "",
        `\`${text.slice(0, 220)}\``,
      ].join("\n");
    }
    if (/memory|allocat|out of|OOM/i.test(text)) {
      return [
        "**Not enough memory for this model.**",
        "",
        `\`${text.slice(0, 160)}\``,
        "",
        "Close a few tabs, or switch to **SmolLM2 135M** in the model panel — it needs a fraction of the RAM.",
      ].join("\n");
    }
    if (/webgpu|adapter|shader/i.test(text)) {
      return [
        "**WebGPU could not start.**",
        "",
        "Veltrion falls back to WASM automatically. If this kept failing, the GPU path is the problem, not the model:",
        "",
        `\`${text.slice(0, 200)}\``,
      ].join("\n");
    }
    return `**Load failed.**\n\n\`${text.slice(0, 300)}\``;
  }

  function stop() {
    controller?.abort();
  }

  async function send(textOverride) {
    if (busy) return;
    const text = String(textOverride ?? input.value).trim();
    const staged = attach;
    const image = staged?.kind === "image" ? staged : null;
    if (!text && !image) return;

    let content = text;
    if (staged?.kind === "text") {
      content = `${text}\n\n---\nAttached file ${staged.path}:\n\n\`\`\`\n${staged.content}\n\`\`\``;
    }
    const userMessage = { role: "user", content: content || "What is in this image?" };
    if (image) userMessage.image = { name: image.name, path: image.path, dataUrl: image.dataUrl };
    messages.push(userMessage);

    input.value = "";
    autosize();
    clearAttach();
    busy = true;
    sendButton.disabled = true;
    stopButton.hidden = false;
    writeConversation();
    thread.replaceChildren(...messages.map((message) => bubble(message)));

    const reply = { role: "assistant", content: "", thinking: "" };
    messages.push(reply);
    const node = bubble(reply);
    thread.append(node);
    const md = node.querySelector(".ai-markdown");
    const thinkingHost = node.querySelector(".ai-bubble");
    let raw = "";
    let thinkingNode = null;
    controller = new AbortController();

    const onToken = (fragment) => {
      raw += fragment;
      if (stillThinking(raw)) {
        reply.thinking = raw.replace(/^[\s\S]*?<think[^>]*>/i, "").trim();
        if (!thinkingNode) {
          thinkingNode = h("div", { class: "ai-thinking-live" }, h("i", { class: "ai-pulse" }), "reasoning…");
          thinkingHost.insertBefore(thinkingNode, md);
        }
        if (prefs.showThinking) md.innerHTML = renderMarkdown(reply.thinking);
        return;
      }
      if (thinkingNode) {
        thinkingNode.remove();
        thinkingNode = null;
      }
      md.innerHTML = renderMarkdown(visibleWhileStreaming(raw));
      thread.scrollTop = thread.scrollHeight;
    };

    const onDone = (finalReply) => {
      const answer = finalText(raw || finalReply);
      reply.content = answer || "_The model returned an empty reply._";
      md.innerHTML = renderMarkdown(reply.content);
      if (reply.thinking && !prefs.showThinking) {
        const details = h("details", { class: "ai-thinking" }, h("summary", {}, "Reasoning"));
        details.append(h("pre", {}, reply.thinking));
        thinkingHost.insertBefore(details, md);
      }
    };

    try {
      setStatus("busy", image ? "opening the image…" : "thinking…");
      if (image) {
        const ready = await ensureVisionEngine({ announce: false });
        if (!ready) throw new Error("The vision model did not finish loading.");
        const history = fitConversation([
          { role: "system", content: systemPrompt() },
          ...messages.filter((message) => message !== reply && !message.error).map(({ role, content: body }) => ({ role, content: body })),
        ]);
        const question = text || "Describe this image in detail.";
        await streamVision({
          engine: ready,
          image: image.dataUrl,
          prompt: history.length > 2 ? `${question}` : question,
          maxTokens: prefs.maxTokens,
          temperature: Math.min(1, prefs.temperature),
          signal: controller.signal,
          onToken,
          onDone,
        });
        setStatus("ready", `ready · ${ready.model.label} on ${ready.device.toUpperCase()}`);
      } else {
        let grounding = null;
        if (prefs.grounding && text) {
          setStatus("busy", "reading your files…");
          grounding = await groundQuery(text, { user: userName() }).catch(() => null);
          if (grounding?.matches.length) {
            reply.sources = grounding.matches.map((match) => ({ path: match.path, name: match.name }));
          } else if (grounding) {
            reply.sources = [];
          }
        }
        const ready = await ensureEngine({ announce: false });
        if (!ready) throw new Error("The model did not finish loading.");
        setStatus("busy", "thinking…");
        const system = [systemPrompt(), grounding?.text].filter(Boolean).join("\n\n");
        const history = fitConversation([
          { role: "system", content: system },
          ...messages.filter((message) => message !== reply && !message.error).map(({ role, content: body }) => ({ role, content: body })),
        ]);
        await streamChat({
          engine,
          messages: history,
          maxTokens: prefs.maxTokens,
          temperature: prefs.temperature,
          signal: controller.signal,
          onToken,
          onDone,
        });
        setStatus("ready", `ready · ${engine.model.label} on ${engine.device.toUpperCase()}`);
      }
      paintSources(node, reply);
    } catch (error) {
      if (error?.name === "AbortError" || controller.signal.aborted) {
        reply.content = reply.content || raw || "_Stopped._";
        md.innerHTML = renderMarkdown(finalText(raw) || "_Stopped._");
        setStatus("idle", "stopped");
      } else {
        node.remove();
        const index = messages.indexOf(reply);
        if (index !== -1) messages.splice(index, 1);
        showError(humanError(error));
        setStatus("idle", "failed");
      }
    } finally {
      busy = false;
      sendButton.disabled = false;
      stopButton.hidden = true;
      controller = null;
      writeConversation();
      input.focus();
    }
  }

  /** The footer that says which files answered the question, and opens them. */
  function paintSources(node, message) {
    if (!Array.isArray(message.sources)) return;
    const bubbleBody = node.querySelector(".ai-bubble");
    const run = node.querySelector(".ai-sources");
    run?.remove();
    if (!message.sources.length) {
      bubbleBody.append(h("div", { class: "ai-sources is-empty" }, icon("folder"), "No file in your home folder matched — answered from the model alone."));
      return;
    }
    bubbleBody.append(
      h("div", { class: "ai-sources" },
        icon("folder"),
        h("span", {}, "Read"),
        ...message.sources.map((source) =>
          h(
            "button",
            { class: "ai-source", type: "button", title: source.path, onclick: () => desktop.openApp("editor", { path: source.path }) },
            source.name,
          ),
        ),
      ),
    );
  }

  /** Chat goes to localStorage, but pixels do not — a data URL is not a message. */
  function writeConversation() {
    writeChat(
      messages.map((message) => ({
        role: message.role,
        content: message.content,
        ...(message.thinking ? { thinking: message.thinking } : {}),
        ...(message.error ? { error: true } : {}),
        ...(message.image ? { imageName: message.image.name, imagePath: message.image.path } : {}),
        ...(message.sources ? { sources: message.sources } : {}),
      })),
    );
  }

  async function regenerate(message) {
    if (busy) return;
    const index = messages.indexOf(message);
    if (index <= 0) return;
    const prompt = messages[index - 1];
    messages = messages.slice(0, index - 1);
    writeChat(messages);
    renderThread();
    await send(prompt.content);
  }

  function newChat() {
    messages = [];
    clearChat();
    renderThread();
    input.focus();
  }

  async function saveTranscript() {
    if (!messages.length) {
      desktop.toasts?.info("Nothing to save", "Ask something first.");
      return;
    }
    const user = desktop.account?.username || desktop.session?.username || "user";
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const dir = `/home/${user}/Documents`;
    const path = `${dir}/ai-${stamp}.md`;
    const body = [`# Veltrion AI transcript`, ``, `Model: ${modelById(prefs.modelId).label} · ${engine ? engine.device : "not loaded"}`, ``]
      .concat(messages.flatMap((message) => [`## ${message.role === "user" ? "You" : "Veltrion"}`, ``, message.content, ``]))
      .join("\n");
    try {
      await fs.mkdir(dir);
      await fs.writeFile(path, body, { mime: "text/markdown" });
      desktop.toasts?.success("Saved", path, { actions: [{ label: "Open", onClick: () => desktop.openApp("files", { path: dir }) }] });
    } catch (error) {
      desktop.toasts?.error("Could not save", error?.message || String(error));
    }
  }

  /* ------------------------------------------------------ attachments --- */
  const ATTACHABLE_IMAGE = /\.(png|jpe?g|webp|gif|bmp)$/i;

  function clearAttach() {
    attach = null;
    attachChip.classList.remove("is-on");
    attachChip.replaceChildren(icon("file"), "Attach");
    attachPreview.replaceChildren();
    attachPreview.hidden = true;
  }

  /** The thumbnail that sits above the composer while an image is staged. */
  function paintAttachPreview() {
    if (!attach) {
      attachPreview.replaceChildren();
      attachPreview.hidden = true;
      return;
    }
    const remove = h(
      "button",
      { class: "ai-attach-x", type: "button", title: "Remove", onclick: () => clearAttach() },
      icon("close"),
    );
    const body =
      attach.kind === "image"
        ? [h("img", { src: attach.dataUrl, alt: attach.name }), h("div", { class: "ai-attach-meta" }, h("b", {}, attach.name), h("span", {}, "the assistant will look at this"))]
        : [h("div", { class: "ai-attach-file" }, icon("file")), h("div", { class: "ai-attach-meta" }, h("b", {}, attach.name), h("span", {}, `${attach.content.length} characters`))];
    attachPreview.replaceChildren(h("div", { class: "ai-attach-card" }, ...body, remove));
    attachPreview.hidden = false;
  }

  /** Stage a picture that is already in the filesystem. */
  async function stageImage(entry) {
    const dataUrl = await fs.readDataUrl(entry.path);
    attach = { kind: "image", path: entry.path, name: entry.name, dataUrl };
    attachChip.classList.add("is-on");
    attachChip.replaceChildren(icon("check"), entry.name);
    paintAttachPreview();
  }

  /** A picture pasted or dropped onto the chat — no filesystem record yet. */
  async function stageBlob(blob, name = "pasted image") {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error || new Error("could not read that image"));
      reader.readAsDataURL(blob);
    });
    const ext = (blob.type || "image/png").split("/")[1]?.replace("jpeg", "jpg") || "png";
    const path = `/home/${userName()}/Pictures/${name.replace(/\.[a-z]+$/i, "") || "pasted"}.${ext}`;
    try {
      await fs.mkdir(`/home/${userName()}/Pictures`);
      const response = await fetch(dataUrl);
      const bytes = await response.blob();
      await fs.writeFile(path, new Blob([bytes], { type: blob.type || "image/png" }), { mime: blob.type || "image/png" });
    } catch {
      /* kept in memory even if the copy fails — the model still sees it */
    }
    attach = { kind: "image", path, name: path.split("/").pop(), dataUrl };
    attachChip.classList.add("is-on");
    attachChip.replaceChildren(icon("check"), attach.name);
    paintAttachPreview();
  }

  function userName() {
    return desktop.account?.username || desktop.session?.username || "user";
  }

  async function openFilePicker() {
    const user = desktop.account?.username || desktop.session?.username || "user";
    const roots = [`/home/${user}/Documents`, `/home/${user}/Projects`, `/home/${user}/Pictures`, `/home/${user}`];
    const picker = h("div", { class: "ai-picker-overlay" });
    const list = h("div", { class: "ai-picker-list" }, h("p", { class: "hint" }, "Reading the filesystem…"));
    const close = () => picker.remove();
    picker.append(
      h(
        "div",
        { class: "ai-picker" },
        h("div", { class: "ai-picker-head" }, h("b", {}, "Attach a file"), h("button", { class: "icon-btn", type: "button", onclick: close }, icon("close"))),
        list,
      ),
    );
    picker.addEventListener("click", (event) => {
      if (event.target === picker) close();
    });
    root.append(picker);

    const seen = new Set();
    const items = [];
    for (const dir of roots) {
      const entries = await fs.list(dir).catch(() => []);
      for (const entry of entries) {
        if (entry.type !== "file" || seen.has(entry.path)) continue;
        if (!fs.isTextual(entry) && !ATTACHABLE_IMAGE.test(entry.name)) continue;
        seen.add(entry.path);
        items.push(entry);
      }
    }
    if (!items.length) {
      list.replaceChildren(h("p", { class: "hint" }, "No text files or images in Documents, Projects, Pictures or your home folder yet."));
      return;
    }
    list.replaceChildren(
      ...items.slice(0, 40).map((entry) =>
        h(
          "button",
          {
            class: "ai-picker-item",
            type: "button",
            onclick: async () => {
              try {
                if (ATTACHABLE_IMAGE.test(entry.name)) {
                  await stageImage(entry);
                  close();
                  desktop.toasts?.info("Attached", `${entry.path} — ask something about it`);
                  return;
                }
                const text = await fs.readText(entry.path);
                const clipped = text.slice(0, 12000);
                attach = { kind: "text", path: entry.path, name: entry.name, content: clipped };
                attachChip.classList.add("is-on");
                attachChip.replaceChildren(icon("check"), entry.name);
                paintAttachPreview();
                close();
                desktop.toasts?.info("Attached", `${entry.path} · ${clipped.length} characters`);
              } catch (error) {
                desktop.toasts?.error("Could not read", error?.message || String(error));
              }
            },
          },
          icon(ATTACHABLE_IMAGE.test(entry.name) ? "image" : "file"),
          h("span", {}, entry.name),
          h("span", { class: "ai-picker-meta" }, ATTACHABLE_IMAGE.test(entry.name) ? "image" : formatBytes(entry.size || 0)),
        ),
      ),
    );
  }

  /* --------------------------------------------------------- behaviour --- */
  root.addEventListener("paste", (event) => {
    const item = [...(event.clipboardData?.items || [])].find((entry) => entry.type?.startsWith("image/"));
    if (!item) return;
    const file = item.getAsFile();
    if (!file) return;
    event.preventDefault();
    stageBlob(file, "pasted image").then(
      () => desktop.toasts?.info("Image staged", "Ask something about it, then send."),
      (error) => desktop.toasts?.error("Could not read that image", error?.message || String(error)),
    );
  });

  root.addEventListener("dragover", (event) => {
    if (![...(event.dataTransfer?.items || [])].some((item) => item.kind === "file")) return;
    event.preventDefault();
    // The desktop's own drop handler would otherwise file the same picture into
    // ~/Uploads while this one is staging it for the model.
    event.stopPropagation();
    root.classList.add("is-drop-target");
  });
  root.addEventListener("dragleave", (event) => {
    if (event.target === root) root.classList.remove("is-drop-target");
  });
  root.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files?.[0];
    root.classList.remove("is-drop-target");
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    if (!file.type.startsWith("image/")) {
      desktop.toasts?.info("Only images here", "Use Attach for text files.");
      return;
    }
    stageBlob(file, file.name || "dropped image").then(
      () => desktop.toasts?.info("Image staged", "Ask something about it, then send."),
      (error) => desktop.toasts?.error("Could not read that image", error?.message || String(error)),
    );
  });

  let typing = 0;
  input.addEventListener("input", () => autosize());
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  });
  function autosize() {
    input.style.height = "auto";
    input.style.height = `${Math.min(180, input.scrollHeight)}px`;
    typing = input.value.length;
  }

  detectDevices()
    .then((caps) => {
      capabilities = caps;
      deviceBadge.textContent = engine ? `${engine.device.toUpperCase()} · ${engine.dtype}` : caps.webgpu ? "WebGPU ready" : "WASM only";
      deviceBadge.classList.toggle("is-quiet", !engine);
      paintModel();
      renderEmpty();
      if (engine) setStatus("ready", `ready · ${engine.model.label} on ${engine.device.toUpperCase()}`);
      else setStatus("idle", `${modelById(prefs.modelId).label} is not loaded yet`);
    })
    .catch(() => setStatus("idle", "could not probe this machine"));

  if (args.prompt) {
    input.value = String(args.prompt);
    autosize();
    setTimeout(() => (engine ? send() : input.focus()), 60);
  } else {
    input.focus();
  }

  return () => {
    controller?.abort();
  };
}
