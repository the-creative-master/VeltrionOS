/**
 * Veltrion AI — model catalogue.
 *
 * The runtime is transformers.js (onnxruntime-web under the hood), vendored into
 * `public/ai/` at install time so the engine is local. Only the weights travel
 * over the network, and they come from the model's own Hugging Face repository
 * on first load; the browser cache keeps them afterwards.
 *
 * The catalogue mirrors what BiteSizedUtilities (the user's own repo) actually
 * ships and has evidence for: `onnx-community/Qwen3-0.6B-ONNX` is the model its
 * device logs call "seen working", and SmolLM2 135M is the tiny fallback for
 * machines that cannot hold 0.6B in RAM.
 */

export const AI_MODELS = [
  {
    id: "qwen3-0.6b",
    label: "Qwen 3 0.6B",
    hfId: "onnx-community/Qwen3-0.6B-ONNX",
    altIds: ["onnx-community/Qwen3-0.6B"],
    licence: "Apache-2.0",
    params: "0.6B",
    downloadMB: 400,
    webgpu: true,
    thinking: true,
    badge: "Default · reasons before it answers",
    note: "Qwen 3 0.6B in 4-bit ONNX. It thinks first — Veltrion folds that scratchpad away and shows the answer, with a Reasoning toggle if you want to watch it.",
  },
  {
    id: "smollm2-135m",
    label: "SmolLM2 135M",
    hfId: "HuggingFaceTB/SmolLM2-135M-Instruct",
    altIds: [],
    licence: "Apache-2.0",
    params: "135M",
    downloadMB: 130,
    webgpu: true,
    thinking: false,
    badge: "Tiny · for slow machines",
    note: "A 135M model for tabs with no GPU and little RAM. Fast to download, quick to answer, and not remotely as capable as Qwen.",
  },
];

export const DEFAULT_MODEL_ID = AI_MODELS[0].id;

export function modelById(id) {
  return AI_MODELS.find((model) => model.id === id) || AI_MODELS[0];
}

/** Which quantization to ask for on a given backend. */
export function dtypesFor(device, { f16 = false } = {}) {
  if (device === "webgpu") return f16 ? ["q4f16", "q4"] : ["q4", "q4f16"];
  return ["q4", "int8"];
}

/** Rough download size for the UI, before a single byte is requested. */
export function sizeLabel(model, device) {
  const mb = device === "wasm" ? Math.round(model.downloadMB * 1.15) : model.downloadMB;
  return mb >= 1000 ? `~${(mb / 1000).toFixed(1)} GB` : `~${mb} MB`;
}

/* Personas are system prompts, not personalities baked into the model. */
export const PERSONAS = [
  {
    id: "assistant",
    label: "Veltrion",
    prompt:
      "You are Veltrion, the assistant built into VeltrionOS, a desktop that lives in a browser tab. Answer plainly and briefly. Use markdown when it helps. Never pretend to run code you did not run, and never claim to have looked at files you were not given.",
  },
  {
    id: "coder",
    label: "Coder",
    prompt:
      "You are a patient programming assistant. Prefer small, complete, runnable examples. Name the language on every code block. If the request is ambiguous, state your assumption in one line and continue.",
  },
  {
    id: "tutor",
    label: "Tutor",
    prompt:
      "You are a tutor. Explain the idea first in one sentence, then build it up in short steps with an example, then finish with a question that checks understanding.",
  },
  {
    id: "writer",
    label: "Writer",
    prompt:
      "You are an editor. Rewrite what you are given so it is clearer and shorter, keep the author's voice, and return only the rewrite unless asked to explain the changes.",
  },
];

export const PERSONA_BY_ID = Object.fromEntries(PERSONAS.map((persona) => [persona.id, persona]));
