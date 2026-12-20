/**
 * Veltrion AI — the on-device runtime.
 *
 * transformers.js (with onnxruntime-web inside it) is vendored into
 * `public/ai/transformers.min.js` at install time, so the engine itself is
 * served by Veltrion rather than a CDN; only the weights come from Hugging Face,
 * once, and the browser cache keeps them. The same arrangement the user's
 * BiteSizedUtilities ships — including the two things that actually break it in
 * the field:
 *
 *   · onnxruntime-web must load its .wasm from a path that exists. The default
 *     is a jsDelivr URL that a strict network (or an offline tab) cannot reach,
 *     so the vendored copy under `public/ai/ort/` is probed and used when
 *     present.
 *   · threading needs SharedArrayBuffer, which needs COOP/COEP headers a static
 *     host does not send. Without them ORT must stay single-threaded or it fails
 *     to spawn its pool *after* the model has downloaded.
 */
import { publicUrl } from "../public-url.js";
import { AI_MODELS, dtypesFor, modelById, visionDtypes, visionModelById } from "./models.js";

const TRANSFORMERS_URL = "ai/transformers.min.js";
const ORT_DIR = "ai/ort/";

let libPromise = null;
let libInfo = { source: "unloaded", wasm: "unknown", threads: 1 };

/** What the runtime ended up wired to — shown in the app's diagnostics line. */
export function runtimeInfo() {
  return { ...libInfo };
}

export function hasWebGPU() {
  return typeof navigator !== "undefined" && Boolean(navigator.gpu);
}

function crossOriginIsolated() {
  try {
    return globalThis.crossOriginIsolated === true && typeof SharedArrayBuffer !== "undefined";
  } catch {
    return false;
  }
}

/**
 * Load transformers.js. Imported from our own origin at runtime instead of being
 * bundled: the library drags onnxruntime-web (and a 28 MB wasm) behind it, none
 * of which belongs in the shell's critical path.
 */
export async function loadLibrary() {
  if (libPromise) return libPromise;
  libPromise = (async () => {
    const url = publicUrl(TRANSFORMERS_URL);
    let mod;
    try {
      mod = await import(/* @vite-ignore */ url);
    } catch (error) {
      libInfo = { ...libInfo, source: "failed", detail: error?.message || String(error) };
      throw new Error(`The AI engine could not be loaded from ${url}. ${error?.message || error}`);
    }

    const env = mod.env;
    if (env) {
      env.allowLocalModels = false;
      env.allowRemoteModels = true;
      env.useBrowserCache = true;
    }

    const wasm = env?.backends?.onnx?.wasm;
    const threads = crossOriginIsolated() ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 2)) : 1;
    if (wasm) {
      wasm.numThreads = threads;
      // A worker proxy would need the same headers threading needs.
      if (threads === 1) wasm.proxy = false;
      const local = await probeOrt();
      if (local) wasm.wasmPaths = local;
    }

    libInfo = {
      source: localLabel(),
      version: env?.backends?.onnx?.versions?.web || env?.version || "",
      wasm: wasm ? (wasm.wasmPaths && typeof wasm.wasmPaths === "string" ? "vendored" : "default") : "none",
      threads,
    };
    return mod;
  })();
  libPromise.catch(() => {
    libPromise = null;
  });
  return libPromise;
}

function localLabel() {
  return "public/ai/transformers.min.js";
}

/** Does this deployment ship the ORT wasm next to the shell? */
async function probeOrt() {
  const base = publicUrl(ORT_DIR);
  try {
    const response = await fetch(`${base}ort-wasm-simd-threaded.jsep.wasm`, { method: "HEAD", cache: "no-store" });
    const type = (response.headers.get("content-type") || "").toLowerCase();
    if (response.ok && !type.includes("text/html")) return base;
  } catch {
    /* offline or blocked: fall through to ORT's own default */
  }
  return null;
}

/** Devices this machine can actually run, best first. */
export async function detectDevices() {
  const out = {
    webgpu: false,
    f16: false,
    threads: crossOriginIsolated(),
    cores: typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 0 : 0,
    memoryGB: typeof navigator !== "undefined" ? navigator.deviceMemory || 0 : 0,
    storageGB: 0,
  };
  try {
    if (navigator?.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      out.storageGB = (estimate.quota || 0) / 1024 ** 3;
    }
  } catch {
    /* not fatal */
  }
  try {
    const adapter = await navigator.gpu?.requestAdapter?.({ powerPreference: "high-performance" });
    if (adapter) {
      out.webgpu = true;
      out.f16 = adapter.features?.has?.("shader-f16") === true;
    }
  } catch {
    /* no adapter, no GPU backend */
  }
  return out;
}

export function preferredDevice(capabilities) {
  return capabilities.webgpu ? "webgpu" : "wasm";
}

/* ------------------------------------------------------------ discovery --- */

/**
 * Ask Hugging Face what this repository actually contains before downloading a
 * byte: whether it exists, how big the weights really are (the catalogue number
 * is an estimate), and whether it is gated. A guessed repo id costs a failed
 * attempt on the device; a measured one can be reported honestly.
 */
export async function inspectModel(model, { signal } = {}) {
  const out = { repo: model.hfId, reachable: false, exists: false, bytes: 0, files: 0, error: "" };
  try {
    const response = await fetch(`https://huggingface.co/api/models/${model.hfId}?blobs=true`, { signal });
    out.reachable = true;
    if (response.status === 404) {
      out.error = "repository not found";
      return out;
    }
    if (!response.ok) {
      out.error = `HTTP ${response.status}`;
      return out;
    }
    const json = await response.json();
    const siblings = Array.isArray(json?.siblings) ? json.siblings : [];
    const weights = siblings.filter((file) => /\.(onnx|onnx_data|bin|safetensors)$/i.test(file.rfilename || ""));
    out.exists = true;
    out.files = weights.length;
    out.bytes = weights.reduce((sum, file) => sum + Number(file?.lfs?.size || file?.size || 0), 0);
    out.gated = Boolean(json?.gated);
    out.licence = json?.cardData?.license || "";
    return out;
  } catch (error) {
    out.error = String(error?.message || error);
    return out;
  }
}

/* ------------------------------------------------------------- loading --- */

const engines = new Map();
const visionEngines = new Map();

export function loadedEngine(modelId) {
  return engines.get(modelId) || null;
}

export function forgetEngine(modelId) {
  if (modelId) {
    engines.delete(modelId);
    visionEngines.delete(modelId);
  } else {
    engines.clear();
    visionEngines.clear();
  }
}

/**
 * Download (first time) and instantiate a model. Progress is aggregated across
 * every file the loader asks for — the tokenizer, the config, then the weights —
 * because a progress bar that resets to zero on each file is a progress bar that
 * lies about how long the wait is.
 */
export async function loadEngine({ modelId, device, signal, onProgress } = {}) {
  const model = modelById(modelId);
  if (engines.has(model.id) && engines.get(model.id).device === device) return engines.get(model.id);
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  const mod = await loadLibrary();
  const files = new Map();
  const totals = { loaded: 0, total: 0 };
  const report = (phase, detail) => {
    const percent = totals.total > 0 ? Math.min(100, (totals.loaded / totals.total) * 100) : 0;
    onProgress?.({
      phase,
      detail,
      percent,
      loadedBytes: totals.loaded,
      totalBytes: totals.total,
    });
  };

  const progress_callback = (event) => {
    if (!event) return;
    if (event.status === "progress" && event.file) {
      files.set(event.file, { loaded: event.loaded || 0, total: event.total || 0 });
      totals.loaded = 0;
      totals.total = 0;
      for (const entry of files.values()) {
        totals.loaded += entry.loaded;
        totals.total += entry.total;
      }
      report("downloading", event.file);
    } else if (event.status === "done" && event.file) {
      const entry = files.get(event.file);
      if (entry && entry.total) {
        entry.loaded = entry.total;
        totals.loaded += 0;
      }
      report("downloading", event.file);
    }
  };

  report("loading", model.label);
  const candidates = [model.hfId, ...(model.altIds || [])];
  const errors = [];
  for (const repo of candidates) {
    for (const dtype of dtypesFor(device, { f16: device === "webgpu" })) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      try {
        const generator = await mod.pipeline("text-generation", repo, {
          device,
          dtype,
          progress_callback,
        });
        const engine = { model, generator, device, repo, dtype, mod };
        engines.set(model.id, engine);
        report("ready", `${model.label} · ${device.toUpperCase()} · ${dtype}`);
        return engine;
      } catch (error) {
        errors.push(`${repo} [${dtype}]: ${error?.message || error}`);
      }
    }
  }
  throw new Error(`Could not load ${model.label}. ${errors.join(" · ").slice(0, 400)}`);
}

/* --------------------------------------------------------------- vision --- */

export function loadedVisionEngine(modelId) {
  return visionEngines.get(modelId) || null;
}

/**
 * Load a `image-text-to-text` model: an AutoProcessor plus the three ONNX
 * subgraphs behind AutoModelForImageTextToText. Same ladder idea as the text
 * engine — the mixed fp16/q4 export that the model card documents first, then
 * the all-q4 one — because which quantizations exist in a repository is not
 * something a static catalogue can promise.
 */
export async function loadVisionEngine({ modelId, device, signal, onProgress } = {}) {
  const model = visionModelById(modelId);
  if (visionEngines.has(model.id) && visionEngines.get(model.id).device === device) {
    return visionEngines.get(model.id);
  }
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  const mod = await loadLibrary();
  if (!mod.AutoProcessor || !mod.AutoModelForImageTextToText) {
    throw new Error("This build of the engine has no image support.");
  }

  const files = new Map();
  const totals = { loaded: 0, total: 0 };
  const report = (phase, detail) => {
    const percent = totals.total > 0 ? Math.min(100, (totals.loaded / totals.total) * 100) : 0;
    onProgress?.({ phase, detail, percent, loadedBytes: totals.loaded, totalBytes: totals.total });
  };
  const progress_callback = (event) => {
    if (!event || !event.file) return;
    if (event.status === "progress") {
      files.set(event.file, { loaded: event.loaded || 0, total: event.total || 0 });
      totals.loaded = 0;
      totals.total = 0;
      for (const entry of files.values()) {
        totals.loaded += entry.loaded;
        totals.total += entry.total;
      }
      report("downloading", event.file);
    }
  };

  report("loading", model.label);
  const errors = [];
  for (const repo of [model.hfId, ...(model.altIds || [])]) {
    for (const dtype of visionDtypes(device, { f16: device === "webgpu" })) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      try {
        const processor = await mod.AutoProcessor.from_pretrained(repo, { progress_callback });
        const textModel = await mod.AutoModelForImageTextToText.from_pretrained(repo, { device, dtype, progress_callback });
        const engine = { model, mod, processor, textModel, device, repo, dtype };
        visionEngines.set(model.id, engine);
        report("ready", `${model.label} · ${device.toUpperCase()}`);
        return engine;
      } catch (error) {
        errors.push(`${repo} [${JSON.stringify(dtype)}]: ${error?.message || error}`);
      }
    }
  }
  throw new Error(`Could not load ${model.label}. ${errors.join(" · ").slice(0, 400)}`);
}

/** The prompt for one image + one question, in the shape this model documents. */
export function visionMessages(model, prompt) {
  if (model?.promptStyle === "string") {
    return [{ role: "user", content: `<image>${prompt}` }];
  }
  return [{ role: "user", content: [{ type: "image" }, { type: "text", text: prompt }] }];
}

/**
 * Ask a question about an image. `image` is anything `load_image` accepts — a
 * data URL is what the app hands over, because the picture is already in the
 * virtual filesystem and never needs to touch the network.
 */
export async function streamVision({
  engine,
  image,
  prompt,
  maxTokens = 320,
  temperature = 0.6,
  signal,
  onToken,
  onDone,
} = {}) {
  if (!engine?.textModel) throw new Error("No vision model is loaded.");
  const { mod, processor, textModel, model } = engine;
  const loaded = await mod.load_image(image);

  const messages = visionMessages(model, prompt);
  const chat = processor.apply_chat_template(messages, { add_generation_prompt: true });
  const inputs = await processor(loaded, chat, { add_special_tokens: false });

  const stopper = mod.InterruptableStoppingCriteria ? new mod.InterruptableStoppingCriteria() : null;
  const abort = () => stopper?.interrupt();
  signal?.addEventListener?.("abort", abort, { once: true });

  const streamer = new mod.TextStreamer(processor.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function(fragment) {
      if (signal?.aborted) return;
      onToken?.(fragment);
    },
  });

  try {
    const outputs = await textModel.generate({
      ...inputs,
      max_new_tokens: maxTokens,
      do_sample: temperature > 0.15,
      temperature: Math.max(0.1, temperature),
      repetition_penalty: 1.05,
      streamer,
      ...(stopper ? { stopping_criteria: stopper } : {}),
    });
    const promptLength = inputs.input_ids?.dims?.at(-1) || 0;
    let text = "";
    try {
      const generated = promptLength ? outputs.slice(null, [promptLength, null]) : outputs;
      const decoded = processor.batch_decode(generated, { skip_special_tokens: true });
      text = Array.isArray(decoded) ? decoded[0] || "" : String(decoded || "");
    } catch {
      text = "";
    }
    onDone?.(text);
    return text;
  } finally {
    signal?.removeEventListener?.("abort", abort);
  }
}

/* ------------------------------------------------------------ inference --- */

/**
 * Stream a reply. `onToken` receives the *visible* delta (thinking removed);
 * `onThinking` gets the raw scratchpad delta when the model is reasoning, so the
 * UI can show a "reasoning…" ticker without dumping it into the answer.
 */
export async function streamChat({
  engine,
  messages,
  maxTokens = 420,
  temperature = 0.7,
  signal,
  onToken,
  onThinking,
  onDone,
} = {}) {
  if (!engine?.generator) throw new Error("No model is loaded.");
  const { mod, generator } = engine;
  const tokenizer = generator.tokenizer;

  const stopper = mod.InterruptableStoppingCriteria ? new mod.InterruptableStoppingCriteria() : null;
  const abort = () => stopper?.interrupt();
  signal?.addEventListener?.("abort", abort, { once: true });

  const streamer = new mod.TextStreamer(tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function(fragment) {
      if (signal?.aborted) return;
      onToken?.(fragment);
    },
  });

  try {
    const output = await generator(messages, {
      max_new_tokens: maxTokens,
      do_sample: temperature > 0.15,
      temperature: Math.max(0.1, temperature),
      top_p: 0.95,
      repetition_penalty: 1.05,
      streamer,
      ...(stopper ? { stopping_criteria: stopper } : {}),
    });
    const text = finalFromOutput(output, tokenizer, messages);
    onDone?.(text);
    return text;
  } finally {
    signal?.removeEventListener?.("abort", abort);
  }
}

/** The generated part of a pipeline result, whichever shape it came back in. */
function finalFromOutput(output, tokenizer, messages) {
  const first = Array.isArray(output) ? output[0] : output;
  const generated = first?.generated_text;
  if (typeof generated === "string") return generated;
  if (Array.isArray(generated)) {
    const last = generated[generated.length - 1];
    if (typeof last === "string") return last;
    if (last && typeof last.content === "string") return last.content;
  }
  return "";
}

/** Trim the conversation to something a 0.6B model can hold. */
export function fitConversation(messages, { characters = 6000 } = {}) {
  const kept = [];
  let budget = characters;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    const cost = String(message.content || "").length;
    if (cost > budget && kept.length > 0) break;
    kept.unshift(message);
    budget -= cost;
    if (budget <= 0) break;
  }
  return kept;
}

export const MODEL_IDS = AI_MODELS.map((model) => model.id);
